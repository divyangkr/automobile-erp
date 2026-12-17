import { ConflictException, Injectable } from '@nestjs/common';
import type { Customer, NewRecord } from '@erp/shared-types';
import { CrudService } from '../../common/data/crud.service';
import { FieldConflictException } from '../../common/validation/validation.exception';
import type { CustomerQuery } from './customers.schema';
import { CustomersRepository } from './customers.repository';
import { FollowUpsRepository } from './follow-ups.repository';
import { LeadsRepository } from './leads.repository';
import { TestDrivesRepository } from './test-drives.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';

/**
 * Customer profiles. Rules:
 * - the phone number identifies a customer, so two customers cannot share one (409 on the phone field);
 * - a customer with history (leads, follow-ups, test drives, quotations or bookings) cannot be deleted.
 */
@Injectable()
export class CustomersService extends CrudService<Customer> {
  protected readonly entityName = 'Customer';

  constructor(
    private readonly customers: CustomersRepository,
    private readonly leads: LeadsRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly testDrives: TestDrivesRepository,
    // Read-only use of Sales data. Sales imports CRM, so CRM registers these repositories itself (same data store).
    private readonly quotations: QuotationsRepository,
    private readonly bookings: BookingsRepository,
  ) {
    super(customers);
  }

  async search(query: CustomerQuery = {}): Promise<Customer[]> {
    const all = await this.customers.findAll();
    const term = query.search?.toLowerCase();
    const digits = term?.replace(/\D/g, '') ?? '';
    const found = term
      ? all.filter(
          (c) =>
            [c.id, c.fullName, c.email, c.city, c.address].some((v) => v?.toLowerCase().includes(term)) ||
            (digits.length >= 3 && c.phone.includes(digits)),
        )
      : all;
    return found.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  override async create(data: NewRecord<Customer>): Promise<Customer> {
    await this.assertPhoneUnique(data.phone);
    return super.create(data);
  }

  override async update(id: string, changes: Partial<NewRecord<Customer>>): Promise<Customer> {
    if (changes.phone !== undefined) await this.assertPhoneUnique(changes.phone, id);
    return super.update(id, changes);
  }

  override async remove(id: string): Promise<void> {
    await this.findOne(id);
    const [leads, followUps, testDrives, quotations, bookings] = await Promise.all([
      this.leads.findAll(),
      this.followUps.findAll(),
      this.testDrives.findAll(),
      this.quotations.findAll(),
      this.bookings.findAll(),
    ]);
    if (quotations.some((q) => q.customerId === id) || bookings.some((b) => b.customerId === id)) {
      throw new ConflictException(`Customer ${id} has quotations or bookings and cannot be deleted`);
    }
    const history =
      leads.some((l) => l.customerId === id) ||
      followUps.some((f) => f.customerId === id) ||
      testDrives.some((t) => t.customerId === id);
    if (history) {
      throw new ConflictException(`Customer ${id} has enquiries, follow-ups or test drives and cannot be deleted`);
    }
    await super.remove(id);
  }

  private async assertPhoneUnique(phone: string, exceptId?: string): Promise<void> {
    const existing = await this.customers.findByPhone(phone);
    if (existing && existing.id !== exceptId) {
      throw new FieldConflictException('phone', `This phone number belongs to ${existing.fullName} (${existing.id})`);
    }
  }
}
