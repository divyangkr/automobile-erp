import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AuthUser,
  Booking,
  CreateVehicleRequest,
  Customer,
  InspectVehicleRequest,
  InventorySummary,
  PurchaseOrder,
  ReceiveVehicleRequest,
  UpdateVehicleRequest,
  Vehicle,
  VehicleDetail,
  VehicleView,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, byId } from '../crm/crm.rules';
import { CustomersRepository } from '../crm/customers.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { EmployeesRepository } from '../employees/employees.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import {
  AGEING_ALERT_DAYS,
  LOW_STOCK_THRESHOLD,
  ageInDays,
  ageingBuckets,
  isInYard,
  stockStateOf,
} from './inventory.calculations';
import { PurchaseOrdersRepository } from './purchase-orders.repository';
import { VariantsService } from './variants.service';
import type { VehicleQuery } from './vehicles.schema';
import { VehiclesRepository } from './vehicles.repository';

/**
 * Individual vehicles: adding incoming stock, receiving, inspection and monitoring.
 * Status moves in_transit → received → in_stock here; allotted and sold are set only by Sales (BookingsService).
 */
@Injectable()
export class VehiclesService {
  constructor(
    private readonly vehicles: VehiclesRepository,
    private readonly variants: VariantsService,
    private readonly bookings: BookingsRepository,
    private readonly customers: CustomersRepository,
    private readonly testDrives: TestDrivesRepository,
    private readonly employees: EmployeesRepository,
    private readonly orders: PurchaseOrdersRepository,
  ) {}

  async findAll(query: VehicleQuery = {}): Promise<VehicleView[]> {
    const [vehicles, bookings, customers, orders] = await Promise.all([
      this.vehicles.findAll(),
      this.bookings.findAll(),
      this.customers.findAll(),
      this.orders.findAll(),
    ]);
    const today = todayInIndia();
    const search = query.search?.toLowerCase();
    const customerMap = byId(customers);
    const orderOf = orderByVehicle(orders);
    return vehicles
      .filter((v) => !query.variantId || v.variantId === query.variantId)
      .filter((v) => !query.model || v.model === query.model)
      .map((v) => this.view(v, bookings, customerMap, today, orderOf.get(v.id)))
      .filter((v) => !query.state || v.stockState === query.state)
      .filter(
        (v) =>
          !search ||
          [v.vin, v.engineNumber, v.model, v.variant, v.colour, v.manufacturerRef, v.booking?.reference, v.booking?.customerName, v.purchaseOrder?.reference]
            .some((text) => text?.toLowerCase().includes(search)),
      )
      .sort((a, b) => a.model.localeCompare(b.model) || a.variant.localeCompare(b.variant) || a.id.localeCompare(b.id));
  }

  async findOne(id: string): Promise<VehicleDetail> {
    const vehicle = await this.getRecord(id);
    const [bookings, customers, orders, variant, employee] = await Promise.all([
      this.bookings.findAll(),
      this.customers.findAll(),
      this.orders.findAll(),
      this.variants.getRecord(vehicle.variantId).catch(() => undefined),
      vehicle.inspection?.inspectedById ? this.employees.findById(vehicle.inspection.inspectedById) : undefined,
    ]);
    return {
      ...this.view(vehicle, bookings, byId(customers), todayInIndia(), orderByVehicle(orders).get(vehicle.id)),
      variantDetails: variant,
      inspectedByName: employee?.fullName,
    };
  }

  /** An incoming vehicle (in transit), or one that has already arrived when receivedOn is given (awaiting inspection). */
  async create(input: CreateVehicleRequest): Promise<VehicleDetail> {
    const variant = await this.variants.getRecord(input.variantId).catch(() => {
      throw ValidationException.forField('variantId', `Catalogue variant ${input.variantId} was not found`);
    });
    if (!variant.active) {
      throw ValidationException.forField('variantId', `${variant.model} ${variant.variant} is inactive in the catalogue`);
    }
    assertColourOffered(input.colour, variant.colours);
    assertNotAfter(input.receivedOn, todayInIndia(), 'receivedOn', 'The arrival date cannot be in the future');
    await this.assertUnique(input);

    const created = await this.vehicles.create({
      variantId: variant.id,
      vin: input.vin,
      engineNumber: input.engineNumber.toUpperCase(),
      model: variant.model,
      variant: variant.variant,
      colour: offeredSpelling(input.colour, variant.colours),
      fuelType: variant.fuelType,
      manufacturerRef: input.manufacturerRef,
      purchasePrice: input.purchasePrice,
      status: input.receivedOn ? 'received' : 'in_transit',
      expectedOn: input.receivedOn ? undefined : input.expectedOn,
      receivedOn: input.receivedOn,
      notes: input.notes,
    });
    return this.findOne(created.id);
  }

  /** Record details only. Status is not editable: see receive, inspect and the Sales actions. */
  async update(id: string, changes: UpdateVehicleRequest): Promise<VehicleDetail> {
    const vehicle = await this.getRecord(id);
    if (vehicle.status === 'sold') {
      throw new ConflictException('This vehicle has been delivered to a customer, so its record is kept as it is');
    }
    for (const field of ['vin', 'engineNumber', 'colour'] as const) {
      if (field in changes && changes[field] === undefined) throw ValidationException.forField(field, `${field} cannot be empty`);
    }
    const update: Partial<Vehicle> = { ...changes } as Partial<Vehicle>;
    if (changes.colour !== undefined && changes.colour !== vehicle.colour) {
      if (vehicle.status === 'allotted') {
        throw ValidationException.forField('colour', 'This vehicle is reserved for a booking, so its colour cannot change');
      }
      const variant = await this.variants.getRecord(vehicle.variantId);
      assertColourOffered(changes.colour, variant.colours);
      update.colour = offeredSpelling(changes.colour, variant.colours);
    }
    if (changes.engineNumber) update.engineNumber = changes.engineNumber.toUpperCase();
    if (changes.expectedOn && vehicle.status !== 'in_transit') {
      throw ValidationException.forField('expectedOn', 'The vehicle has already arrived');
    }
    await this.assertUnique({ vin: changes.vin, engineNumber: update.engineNumber }, id);
    await this.vehicles.update(id, update);
    return this.findOne(id);
  }

  /** In transit → received (awaiting inspection). */
  async receive(id: string, input: ReceiveVehicleRequest): Promise<VehicleDetail> {
    const vehicle = await this.getRecord(id);
    if (vehicle.status !== 'in_transit') {
      throw new ConflictException(`This vehicle has already arrived (${vehicle.receivedOn ?? 'date not recorded'})`);
    }
    assertNotAfter(input.receivedOn, todayInIndia(), 'receivedOn', 'The arrival date cannot be in the future');
    await this.vehicles.update(id, {
      status: 'received',
      receivedOn: input.receivedOn,
      expectedOn: undefined,
      ...(input.notes ? { notes: input.notes } : {}),
    });
    return this.findOne(id);
  }

  /**
   * Arrival inspection. Passed → in stock (available to Sales). Failed → stays received with the reason, and
   * can be inspected again once the problem is fixed.
   */
  async inspect(id: string, input: InspectVehicleRequest, user: AuthUser): Promise<VehicleDetail> {
    const vehicle = await this.getRecord(id);
    if (vehicle.status === 'in_transit') {
      throw ValidationException.forField('result', 'Record the vehicle’s arrival before inspecting it');
    }
    if (vehicle.status !== 'received') {
      throw new ConflictException('This vehicle has already passed inspection');
    }
    assertNotAfter(input.inspectedOn, todayInIndia(), 'inspectedOn', 'The inspection date cannot be in the future');
    assertNotBefore(input.inspectedOn, vehicle.receivedOn ?? input.inspectedOn, 'inspectedOn', 'The inspection cannot be before the arrival date');
    if (input.result === 'failed' && !input.notes) {
      throw ValidationException.forField('notes', 'Describe what failed the inspection');
    }
    await this.vehicles.update(id, {
      status: input.result === 'passed' ? 'in_stock' : 'received',
      inspection: {
        result: input.result,
        inspectedOn: input.inspectedOn,
        ...(user.employeeId ? { inspectedById: user.employeeId } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
      },
    });
    return this.findOne(id);
  }

  /** Only a vehicle nothing refers to, not reserved or delivered, e.g. one entered by mistake. */
  async remove(id: string): Promise<void> {
    const vehicle = await this.getRecord(id);
    if (vehicle.status === 'allotted' || vehicle.status === 'sold') {
      throw new ConflictException('A reserved or delivered vehicle belongs to a booking, so it is kept');
    }
    const [bookings, testDrives] = await Promise.all([this.bookings.findAll(), this.testDrives.findAll()]);
    if (bookings.some((b) => b.vehicleId === id) || testDrives.some((t) => t.vehicleId === id)) {
      throw new ConflictException('Bookings or test drives refer to this vehicle, so it is kept');
    }
    const order = orderByVehicle(await this.orders.findAll()).get(id);
    if (order) throw new ConflictException(`This vehicle was dispatched against purchase order ${order.reference}, so it is kept`);
    await this.vehicles.delete(id);
  }

  async summary(): Promise<InventorySummary> {
    const [vehicles, variants, bookings] = await Promise.all([
      this.vehicles.findAll(),
      this.variants.findAll({ active: 'true' }),
      this.bookings.findAll(),
    ]);
    const today = todayInIndia();
    const month = today.slice(0, 7);
    const states = vehicles.map(stockStateOf);
    const count = (state: string) => states.filter((s) => s === state).length;
    const deliveredThisMonth = bookings.filter((b) => b.status === 'completed' && b.completedOn?.startsWith(month)).length;
    return {
      today,
      total: vehicles.filter((v) => v.status !== 'sold').length,
      available: count('available'),
      reserved: count('reserved'),
      inTransit: count('incoming'),
      awaitingInspection: count('awaiting_inspection'),
      inspectionFailed: count('inspection_failed'),
      deliveredThisMonth,
      stockValue: vehicles.filter(isInYard).reduce((sum, v) => sum + (v.purchasePrice ?? 0), 0),
      ageing: ageingBuckets(vehicles, today),
      agedVehicles: vehicles.filter((v) => (ageInDays(v, today) ?? 0) > AGEING_ALERT_DAYS).length,
      ageingAlertDays: AGEING_ALERT_DAYS,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      lowStock: variants.filter((v) => v.lowStock),
    };
  }

  // ---------------------------------------------------------------- helpers

  private async getRecord(id: string): Promise<Vehicle> {
    const vehicle = await this.vehicles.findById(id);
    if (!vehicle) throw new NotFoundException(`Vehicle ${id} was not found`);
    return vehicle;
  }

  /** A VIN and an engine number each identify exactly one vehicle. */
  private async assertUnique(input: { vin?: string; engineNumber?: string }, exceptId?: string): Promise<void> {
    const others = (await this.vehicles.findAll()).filter((v) => v.id !== exceptId);
    const vinClash = input.vin && others.find((v) => v.vin === input.vin);
    if (vinClash) throw new FieldConflictException('vin', `A vehicle with VIN ${input.vin} already exists (${vinClash.id})`);
    const engine = input.engineNumber?.toUpperCase();
    const engineClash = engine && others.find((v) => v.engineNumber === engine);
    if (engineClash) {
      throw new FieldConflictException('engineNumber', `A vehicle with engine number ${engine} already exists (${engineClash.id})`);
    }
  }

  private view(vehicle: Vehicle, bookings: Booking[], customers: Map<string, Customer>, today: string, order?: { id: string; reference: string }): VehicleView {
    const stockState = stockStateOf(vehicle);
    // The booking holding a reserved vehicle, or the one that bought a delivered one.
    const booking = bookings.find((b) => b.vehicleId === vehicle.id && (b.status === 'allocated' || b.status === 'completed'));
    return {
      ...vehicle,
      stockState,
      ageDays: ageInDays(vehicle, today),
      booking: booking && {
        id: booking.id,
        reference: booking.reference,
        customerName: customers.get(booking.customerId)?.fullName ?? booking.customerId,
        status: booking.status,
      },
      ...(order ? { purchaseOrder: { id: order.id, reference: order.reference } } : {}),
    };
  }
}

/** Vehicle id → the purchase order it was dispatched against. */
function orderByVehicle(orders: PurchaseOrder[]): Map<string, PurchaseOrder> {
  return new Map(orders.flatMap((o) => o.units.filter((u) => u.vehicleId).map((u) => [u.vehicleId!, o] as const)));
}

function assertColourOffered(colour: string, offered: string[]): void {
  if (!offered.some((c) => c.toLowerCase() === colour.toLowerCase())) {
    throw ValidationException.forField('colour', `Choose one of the catalogue colours: ${offered.join(', ')}`);
  }
}

/** The catalogue's spelling of a colour typed in another case. */
function offeredSpelling(colour: string, offered: string[]): string {
  return offered.find((c) => c.toLowerCase() === colour.toLowerCase()) ?? colour;
}
