import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AllocateUnitsRequest,
  CreatePurchaseOrderRequest,
  DispatchUnitRequest,
  PlacePurchaseOrderRequest,
  PurchaseOrder,
  PurchaseOrderDetail,
  PurchaseOrderLine,
  PurchaseOrderLineInput,
  PurchaseOrderUnit,
  PurchaseOrderView,
  PurchasePlanRow,
  UpdateUnitRequest,
  Vehicle,
} from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { assertNotAfter, assertNotBefore, byId } from '../crm/crm.rules';
import { BookingsRepository } from '../sales/bookings.repository';
import { nextPurchaseOrderReference, orderProgress, orderValue, procurementCounts, purchasePlan, unitState } from './procurement.calculations';
import { checkVins, type PurchaseOrderQuery } from './purchase-orders.schema';
import { PurchaseOrdersRepository } from './purchase-orders.repository';
import { VariantsRepository } from './variants.repository';
import { VehiclesRepository } from './vehicles.repository';
import { VehiclesService } from './vehicles.service';

/**
 * Procurement (Inventory): purchase planning and orders to the manufacturer. Rules:
 * - an order starts as a draft (a planned requirement) and is placed with an order date; only drafts are edited;
 * - the manufacturer allocates vehicles against a line, never more than ordered; VINs may follow later;
 * - dispatching a unit creates the Inventory vehicle (in transit) through VehiclesService, so receiving and the
 *   arrival inspection are the existing Inventory steps, and a vehicle is available only after passing inspection;
 * - a VIN identifies one vehicle across vehicles and every order;
 * - an order can be cancelled only while nothing has been dispatched.
 * Finance keeps manufacturer invoices and payments; Sales only reads these records.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly orders: PurchaseOrdersRepository,
    private readonly variants: VariantsRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly vehiclesService: VehiclesService,
    private readonly bookings: BookingsRepository,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(query: PurchaseOrderQuery = {}): Promise<PurchaseOrderView[]> {
    const [orders, vehicles] = await Promise.all([this.orders.findAll(), this.vehicles.findAll()]);
    const vehicleMap = byId(vehicles);
    const term = query.search?.toLowerCase();
    return orders
      .filter((o) => !query.status || o.status === query.status)
      .filter(
        (o) =>
          !term ||
          [o.reference, o.manufacturer, ...o.lines.map((l) => `${l.model} ${l.variant} ${l.colour}`), ...o.units.map((u) => u.vin)].some((v) =>
            v?.toLowerCase().includes(term),
          ),
      )
      .map((o) => this.view(o, vehicleMap))
      .sort((a, b) => b.reference.localeCompare(a.reference));
  }

  async detail(id: string): Promise<PurchaseOrderDetail> {
    const order = await this.getRecord(id);
    const vehicleMap = byId(await this.vehicles.findAll());
    const lines = new Map(order.lines.map((l) => [l.id, l]));
    return {
      ...this.view(order, vehicleMap),
      lineCounts: order.lines.map((l) => ({ ...l, ...procurementCounts(order, vehicleMap, [l.id]) })),
      unitViews: order.units.map((u) => {
        const line = lines.get(u.lineId);
        const vehicle = u.vehicleId ? vehicleMap.get(u.vehicleId) : undefined;
        return {
          ...u,
          state: unitState(vehicle),
          model: line?.model ?? '',
          variant: line?.variant ?? '',
          colour: line?.colour ?? '',
          expectedOn: vehicle?.expectedOn,
          receivedOn: vehicle?.receivedOn,
        };
      }),
    };
  }

  async plan(): Promise<PurchasePlanRow[]> {
    const [variants, vehicles, bookings, orders] = await Promise.all([
      this.variants.findAll(),
      this.vehicles.findAll(),
      this.bookings.findAll(),
      this.orders.findAll(),
    ]);
    return purchasePlan(variants, vehicles, bookings, orders);
  }

  // ---------------------------------------------------------------- drafts

  /** A new order is a draft: the planned requirement, until it is placed. */
  async create(input: CreatePurchaseOrderRequest): Promise<PurchaseOrderDetail> {
    const lines = await this.buildLines(input.lines);
    const existing = await this.orders.findAll();
    const manufacturer = input.manufacturer ?? (await this.variants.findById(lines[0].variantId))?.manufacturer ?? 'Manufacturer';
    const order = await this.orders.create({
      reference: nextPurchaseOrderReference(todayInIndia(), existing.map((o) => o.reference)),
      manufacturer,
      status: 'draft',
      expectedDeliveryDate: input.expectedDeliveryDate,
      lines,
      units: [],
      notes: input.notes,
    });
    return this.detail(order.id);
  }

  async update(id: string, changes: Partial<CreatePurchaseOrderRequest>): Promise<PurchaseOrderDetail> {
    const order = await this.getRecord(id);
    if (order.status !== 'draft') throw new ConflictException('Only a draft order can be edited. A placed order changes through allocation and dispatch.');
    if ('manufacturer' in changes && !changes.manufacturer) throw ValidationException.forField('manufacturer', 'Manufacturer cannot be empty');
    const update: Partial<PurchaseOrder> = { ...changes } as Partial<PurchaseOrder>;
    if (changes.lines) update.lines = await this.buildLines(changes.lines);
    await this.orders.update(id, update);
    return this.detail(id);
  }

  async place(id: string, input: PlacePurchaseOrderRequest): Promise<PurchaseOrderDetail> {
    const order = await this.getRecord(id);
    if (order.status !== 'draft') throw new ConflictException(`This order is ${order.status === 'placed' ? 'already placed' : 'cancelled'}`);
    assertNotAfter(input.orderDate, todayInIndia(), 'orderDate', 'The order date cannot be in the future');
    const expected = input.expectedDeliveryDate ?? order.expectedDeliveryDate;
    assertNotBefore(expected, input.orderDate, 'expectedDeliveryDate', 'Expected delivery cannot be before the order date');
    await this.orders.update(id, { status: 'placed', orderDate: input.orderDate, expectedDeliveryDate: expected });
    return this.detail(id);
  }

  async cancel(id: string, reason: string): Promise<PurchaseOrderDetail> {
    const order = await this.getRecord(id);
    if (order.status === 'cancelled') throw new ConflictException('This order is already cancelled');
    const dispatched = order.units.filter((u) => u.vehicleId).length;
    if (dispatched > 0) {
      throw new ConflictException(`${dispatched} vehicle(s) on this order are already dispatched, so it cannot be cancelled`);
    }
    await this.orders.update(id, { status: 'cancelled', cancelledOn: todayInIndia(), cancellationReason: reason });
    return this.detail(id);
  }

  /** Administrators only: a draft entered by mistake. */
  async remove(id: string): Promise<void> {
    const order = await this.getRecord(id);
    if (order.status !== 'draft') throw new ConflictException('Only a draft order can be deleted. Cancel a placed order instead.');
    await this.orders.delete(id);
  }

  // ---------------------------------------------------------------- manufacturer allocation and dispatch

  /** The manufacturer allocates vehicles against a line: one unit per VIN, or `quantity` units with VINs to follow. */
  async allocate(id: string, input: AllocateUnitsRequest): Promise<PurchaseOrderDetail> {
    const order = await this.getPlaced(id, 'allocated vehicles');
    const line = this.getLine(order, input.lineId);
    assertNotAfter(input.allocatedOn, todayInIndia(), 'allocatedOn', 'The allocation date cannot be in the future');
    assertNotBefore(input.allocatedOn, order.orderDate ?? input.allocatedOn, 'allocatedOn', 'The allocation cannot be before the order date');
    const vins = input.vins ? checkVins(input.vins) : [];
    const count = vins.length || (input.quantity ?? 1);
    const left = line.quantity - order.units.filter((u) => u.lineId === line.id).length;
    if (count > left) {
      throw ValidationException.forField(vins.length ? 'vins' : 'quantity', left === 0 ? 'Every vehicle on this line is already allocated' : `Only ${left} more can be allocated on this line`);
    }
    for (const vin of vins) await this.assertVinFree(vin, 'vins');

    let next = order.units.reduce((max, u) => Math.max(max, u.id), 0);
    const units: PurchaseOrderUnit[] = Array.from({ length: count }, (_, i) => ({
      id: ++next,
      lineId: line.id,
      allocatedOn: input.allocatedOn,
      ...(vins[i] ? { vin: vins[i] } : {}),
    }));
    await this.orders.update(id, { units: [...order.units, ...units] });
    return this.detail(id);
  }

  /** VIN and engine number of an allocated unit, before it is dispatched. */
  async updateUnit(id: string, unitId: number, changes: Partial<UpdateUnitRequest>): Promise<PurchaseOrderDetail> {
    const order = await this.getPlaced(id, 'changed');
    const unit = this.getUnit(order, unitId);
    if (unit.vehicleId) throw new ConflictException('This vehicle is dispatched. Correct its details on the vehicle record in Stock.');
    if (changes.vin) await this.assertVinFree(changes.vin, 'vin', { orderId: id, unitId });
    if (changes.engineNumber) await this.assertEngineFree(changes.engineNumber.toUpperCase());
    const updated: PurchaseOrderUnit = {
      ...unit,
      ...('vin' in changes ? { vin: changes.vin ?? undefined } : {}),
      ...('engineNumber' in changes ? { engineNumber: changes.engineNumber?.toUpperCase() } : {}),
    };
    await this.orders.update(id, { units: order.units.map((u) => (u.id === unitId ? stripEmpty(updated) : u)) });
    return this.detail(id);
  }

  /** Dispatch: creates the Inventory vehicle (in transit), which Inventory then receives and inspects as usual. */
  async dispatch(id: string, unitId: number, input: DispatchUnitRequest): Promise<PurchaseOrderDetail> {
    const order = await this.getPlaced(id, 'dispatched');
    const unit = this.getUnit(order, unitId);
    if (unit.vehicleId) throw new ConflictException(`This vehicle is already dispatched (${unit.vehicleId})`);
    const line = this.getLine(order, unit.lineId);
    assertNotAfter(input.dispatchedOn, todayInIndia(), 'dispatchedOn', 'The dispatch date cannot be in the future');
    assertNotBefore(input.dispatchedOn, unit.allocatedOn, 'dispatchedOn', 'The dispatch cannot be before the allocation date');
    assertNotBefore(input.expectedOn, input.dispatchedOn, 'expectedOn', 'Expected arrival cannot be before the dispatch date');
    await this.assertVinFree(input.vin, 'vin', { orderId: id, unitId });

    // VehiclesService checks the catalogue, colour and that VIN and engine number are new.
    const vehicle = await this.vehiclesService.create({
      variantId: line.variantId,
      vin: input.vin,
      engineNumber: input.engineNumber,
      colour: line.colour,
      manufacturerRef: input.dispatchRef ?? order.reference,
      purchasePrice: line.unitCost,
      expectedOn: input.expectedOn ?? order.expectedDeliveryDate,
      notes: `Ordered on ${order.reference}`,
    });
    // Read again: another request may have changed the order meanwhile (requests that change data run one at a time).
    const latest = await this.getRecord(id);
    await this.orders.update(id, {
      units: latest.units.map((u) =>
        u.id === unitId
          ? stripEmpty({ ...u, vin: vehicle.vin, engineNumber: vehicle.engineNumber, dispatchedOn: input.dispatchedOn, dispatchRef: input.dispatchRef, vehicleId: vehicle.id })
          : u,
      ),
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- helpers

  private view(order: PurchaseOrder, vehicles: Map<string, Vehicle>): PurchaseOrderView {
    const counts = procurementCounts(order, vehicles);
    return { ...order, ...counts, progress: orderProgress(order, counts), orderValue: orderValue(order.lines) };
  }

  /** Lines from the catalogue: active variants, offered colours, model and variant copied; numbered from 1. */
  private async buildLines(input: PurchaseOrderLineInput[]): Promise<PurchaseOrderLine[]> {
    const variants = byId(await this.variants.findAll());
    const seen = new Set<string>();
    return input.map((l, index) => {
      const variant = variants.get(l.variantId);
      if (!variant) throw ValidationException.forField(`lines.${index}.variantId`, `Line ${index + 1}: catalogue variant ${l.variantId} was not found`);
      if (!variant.active) {
        throw ValidationException.forField(`lines.${index}.variantId`, `Line ${index + 1}: ${variant.model} ${variant.variant} is inactive in the catalogue`);
      }
      const colour = variant.colours.find((c) => c.toLowerCase() === l.colour.toLowerCase());
      if (!colour) {
        throw ValidationException.forField(`lines.${index}.colour`, `Line ${index + 1}: choose one of ${variant.colours.join(', ')}`);
      }
      const key = `${variant.id}|${colour}`;
      if (seen.has(key)) {
        throw ValidationException.forField(`lines.${index}.colour`, `Line ${index + 1}: ${variant.model} ${variant.variant} in ${colour} is already on the order`);
      }
      seen.add(key);
      return {
        id: index + 1,
        variantId: variant.id,
        model: variant.model,
        variant: variant.variant,
        colour,
        quantity: l.quantity,
        ...(l.unitCost ? { unitCost: l.unitCost } : {}),
      };
    });
  }

  /** A VIN must not belong to a vehicle, or to another unit on any order. */
  private async assertVinFree(vin: string, field: string, self?: { orderId: string; unitId: number }): Promise<void> {
    const vehicle = (await this.vehicles.findAll()).find((v) => v.vin === vin);
    if (vehicle) throw new FieldConflictException(field, `A vehicle with VIN ${vin} already exists (${vehicle.id})`);
    for (const order of await this.orders.findAll()) {
      const unit = order.units.find((u) => u.vin === vin && !(order.id === self?.orderId && u.id === self.unitId));
      if (unit) throw new FieldConflictException(field, `VIN ${vin} is already allocated on ${order.reference}`);
    }
  }

  private async assertEngineFree(engine: string): Promise<void> {
    const vehicle = (await this.vehicles.findAll()).find((v) => v.engineNumber === engine);
    if (vehicle) throw new FieldConflictException('engineNumber', `A vehicle with engine number ${engine} already exists (${vehicle.id})`);
  }

  private async getRecord(id: string): Promise<PurchaseOrder> {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundException(`Purchase order ${id} was not found`);
    return order;
  }

  private async getPlaced(id: string, action: string): Promise<PurchaseOrder> {
    const order = await this.getRecord(id);
    if (order.status === 'draft') throw new ConflictException(`Place the order before vehicles can be ${action}`);
    if (order.status === 'cancelled') throw new ConflictException(`This order is cancelled, so vehicles cannot be ${action}`);
    return order;
  }

  private getLine(order: PurchaseOrder, lineId: number): PurchaseOrderLine {
    const line = order.lines.find((l) => l.id === lineId);
    if (!line) throw ValidationException.forField('lineId', `Order ${order.reference} has no line ${lineId}`);
    return line;
  }

  private getUnit(order: PurchaseOrder, unitId: number): PurchaseOrderUnit {
    const unit = order.units.find((u) => u.id === unitId);
    if (!unit) throw new NotFoundException(`Order ${order.reference} has no allocated vehicle ${unitId}`);
    return unit;
  }
}

/** Drops fields set to undefined (e.g. a VIN cleared before dispatch). */
function stripEmpty<T extends object>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined)) as T;
}
