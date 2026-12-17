import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateTestDriveRequest, TestDrive, TestDriveView, UpdateTestDriveRequest, Vehicle } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { assertExists } from '../../common/data/crud.service';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { EmployeesRepository } from '../employees/employees.repository';
import { assertActiveEmployee } from '../employees/employees.rules';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { assertHasContact, assertLeadOpenForActivity, becomesInterested, interestFallback, leadsMadeInterested, assertNotBefore, assertNotCleared, byId, contactOf, leadIdsOf } from './crm.rules';
import { CustomersRepository } from './customers.repository';
import { FollowUpsRepository } from './follow-ups.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { LeadsRepository } from './leads.repository';
import type { TestDriveQuery } from './test-drives.schema';
import { TestDrivesRepository } from './test-drives.repository';

export function vehicleLabel(vehicle: Vehicle | undefined, vehicleId: string): string {
  return vehicle ? `${vehicle.model} ${vehicle.variant} · ${vehicle.colour}` : vehicleId;
}

/**
 * Test drives. Rules:
 * - each test drive belongs to a lead or customer (not a lost lead) and uses a vehicle that is in stock;
 * - it cannot be scheduled in the past, and a vehicle cannot have two scheduled test drives at the same date and time;
 * - only scheduled test drives can be rescheduled; feedback and rating can be added at any time;
 * - a test drive cannot be marked completed before its date;
 * - completing a test drive for a New or Contacted lead moves the lead to Interested;
 * - cancelling one moves its Interested leads back to Contacted or New, unless another test drive or a quotation
 *   still counts for them.
 */
@Injectable()
export class TestDrivesService {
  constructor(
    private readonly testDrives: TestDrivesRepository,
    private readonly leads: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly employees: EmployeesRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly quotations: QuotationsRepository,
  ) {}

  async list(query: TestDriveQuery = {}): Promise<TestDriveView[]> {
    const [testDrives, leads, customers, vehicles] = await Promise.all([
      this.testDrives.findAll(),
      this.leads.findAll(),
      this.customers.findAll(),
      this.vehicles.findAll(),
    ]);
    const customerLeads = query.customerId ? leadIdsOf(query.customerId, leads) : undefined;
    const rows = testDrives.filter((t) => {
      if (query.status && t.status !== query.status) return false;
      if (query.leadId && t.leadId !== query.leadId) return false;
      if (customerLeads && t.customerId !== query.customerId && !(t.leadId && customerLeads.has(t.leadId))) return false;
      return true;
    });

    // Scheduled soonest first, then past ones most recent first.
    const when = (t: TestDrive) => `${t.scheduledOn} ${t.scheduledTime}`;
    rows.sort((a, b) => {
      if ((a.status === 'scheduled') !== (b.status === 'scheduled')) return a.status === 'scheduled' ? -1 : 1;
      return a.status === 'scheduled' ? when(a).localeCompare(when(b)) : when(b).localeCompare(when(a));
    });

    const leadMap = byId(leads);
    const customerMap = byId(customers);
    const vehicleMap = byId(vehicles);
    return rows.map((t) => ({
      ...t,
      ...contactOf(t, leadMap, customerMap),
      vehicleLabel: vehicleLabel(vehicleMap.get(t.vehicleId), t.vehicleId),
    }));
  }

  async get(id: string): Promise<TestDrive> {
    const testDrive = await this.testDrives.findById(id);
    if (!testDrive) throw new NotFoundException(`Test drive ${id} was not found`);
    return testDrive;
  }

  async create(request: CreateTestDriveRequest): Promise<TestDrive> {
    assertHasContact(request.leadId, request.customerId);
    const lead = request.leadId ? await this.leads.findById(request.leadId) : undefined;
    if (request.leadId && !lead) throw ValidationException.forField('leadId', `Lead ${request.leadId} does not exist`);
    assertLeadOpenForActivity(lead);
    await assertExists(this.customers, request.customerId, 'customerId', 'Customer');
    await assertActiveEmployee(this.employees, request.salesExecutiveId, 'salesExecutiveId');
    await this.checkSlot(request.vehicleId, request.scheduledOn, request.scheduledTime);
    const created = await this.testDrives.create({ ...request, status: 'scheduled' });
    const by = { leadId: lead?.id, customerId: request.customerId, date: todayInIndia() };
    for (const l of leadsMadeInterested(await this.leads.findAll(), by)) {
      await this.leads.update(l.id, { status: 'interested' });
    }
    return created;
  }

  async update(id: string, changes: UpdateTestDriveRequest): Promise<TestDrive> {
    assertNotCleared(changes, ['vehicleId', 'scheduledOn', 'scheduledTime', 'salesExecutiveId', 'status']);
    const current = await this.get(id);
    const reschedules = ['vehicleId', 'scheduledOn', 'scheduledTime', 'salesExecutiveId'].some(
      (field) => field in changes && changes[field as keyof UpdateTestDriveRequest] !== current[field as keyof TestDrive],
    );
    const statusChange = changes.status !== undefined && changes.status !== current.status;
    if ((reschedules || statusChange) && current.status !== 'scheduled') {
      throw ValidationException.forField('status', `This test drive is ${current.status} and can no longer be changed`);
    }
    await assertActiveEmployee(this.employees, changes.salesExecutiveId, 'salesExecutiveId', current.salesExecutiveId);

    const next = { ...current, ...changes };
    if (reschedules) await this.checkSlot(next.vehicleId, next.scheduledOn, next.scheduledTime, id);
    if (changes.status === 'completed' && next.scheduledOn > todayInIndia()) {
      throw ValidationException.forField('status', 'A test drive cannot be completed before its date');
    }

    const updated = (await this.testDrives.update(id, changes as Partial<TestDrive>))!;
    if (statusChange && changes.status === 'completed' && current.leadId) {
      const lead = await this.leads.findById(current.leadId);
      if (becomesInterested(lead)) {
        await this.leads.update(lead.id, { status: 'interested' });
      }
    }
    if (statusChange && changes.status === 'cancelled') await this.undoInterest(current);
    return updated;
  }

  /**
   * A cancelled test drive no longer makes its leads Interested: each Interested lead it counted for goes back to
   * Contacted or New, unless another test drive or a quotation still counts for it.
   */
  private async undoInterest(drive: TestDrive): Promise<void> {
    const [leads, drives, quotations, followUps] = await Promise.all([
      this.leads.findAll(),
      this.testDrives.findAll(),
      this.quotations.findAll(),
      this.followUps.findAll(),
    ]);
    const affected = leads.filter(
      (l) =>
        l.status === 'interested' &&
        (l.id === drive.leadId || (drive.customerId !== undefined && l.customerId === drive.customerId && l.enquiryDate <= drive.scheduledOn)),
    );
    for (const lead of affected) {
      const status = interestFallback(lead, { drives, quotations, followUps });
      if (status !== 'interested') await this.leads.update(lead.id, { status });
    }
  }

  async remove(id: string): Promise<void> {
    if (!(await this.testDrives.delete(id))) throw new NotFoundException(`Test drive ${id} was not found`);
  }

  /** Vehicle in stock, date not in the past, and no other scheduled drive of the vehicle at that date and time. */
  private async checkSlot(vehicleId: string, date: string, time: string, exceptId?: string): Promise<void> {
    const vehicle = await this.vehicles.findById(vehicleId);
    if (!vehicle) throw ValidationException.forField('vehicleId', `Vehicle ${vehicleId} does not exist`);
    if (vehicle.status !== 'in_stock') {
      throw ValidationException.forField('vehicleId', `Vehicle ${vehicleId} is not in stock, so it cannot be test driven`);
    }
    assertNotBefore(date, todayInIndia(), 'scheduledOn', 'A test drive cannot be scheduled in the past');
    const clash = (await this.testDrives.findAll()).find(
      (t) => t.id !== exceptId && t.status === 'scheduled' && t.vehicleId === vehicleId && t.scheduledOn === date && t.scheduledTime === time,
    );
    if (clash) {
      throw new FieldConflictException('scheduledTime', `This vehicle already has a test drive at ${time} on ${date} (${clash.id})`);
    }
  }
}
