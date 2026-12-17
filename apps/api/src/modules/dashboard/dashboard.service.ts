import { Injectable } from '@nestjs/common';
import type {
  ActivitySummary,
  BookingsSummary,
  DateRange,
  LeadsSummary,
  MonthTargets,
  Permission,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TeamSummary,
} from '@erp/shared-types';
import { CustomersRepository } from '../crm/customers.repository';
import { FollowUpsRepository } from '../crm/follow-ups.repository';
import { TestDrivesRepository } from '../crm/test-drives.repository';
import { LeadsRepository } from '../crm/leads.repository';
import { AttendanceRepository } from '../employees/attendance.repository';
import { DepartmentsRepository } from '../employees/departments.repository';
import { teamSummary } from '../employees/employees.calculations';
import { EmployeesRepository } from '../employees/employees.repository';
import { GstRatesRepository } from '../finance/gst-rates.repository';
import { InvoicesRepository } from '../finance/invoices.repository';
import { PaymentsRepository } from '../sales/payments.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from '../sales/bookings.repository';
import { bookingsSummary, dailyActivity, leadsSummary, pendingTasks, salesSummary, stockSummary } from './dashboard.calculations';
import { monthTargets } from './targets.calculations';
import { todayInIndia } from '../../common/dates';

/**
 * Read-only summaries for the dashboard. Loads records through the other modules'
 * repositories (no dashboard-specific data) and applies the rules in dashboard.calculations.ts.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly customers: CustomersRepository,
    private readonly leads: LeadsRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly bookings: BookingsRepository,
    private readonly invoices: InvoicesRepository,
    private readonly gstRates: GstRatesRepository,
    private readonly payments: PaymentsRepository,
    private readonly employees: EmployeesRepository,
    private readonly departments: DepartmentsRepository,
    private readonly attendance: AttendanceRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly testDrives: TestDrivesRepository,
  ) {}

  today(): string {
    return todayInIndia();
  }

  async sales(range: DateRange): Promise<SalesSummary> {
    const [bookings, customers, employees, gstRates, invoices, payments] = await Promise.all([
      this.bookings.findAll(),
      this.customers.findAll(),
      this.employees.findAll(),
      this.gstRates.findAll(),
      this.invoices.findAll(),
      this.payments.findAll(),
    ]);
    return salesSummary({ bookings, customers, employees, gstRates, invoices, payments }, range);
  }

  async bookingsSummary(range: DateRange): Promise<BookingsSummary> {
    const [bookings, customers, employees] = await Promise.all([
      this.bookings.findAll(),
      this.customers.findAll(),
      this.employees.findAll(),
    ]);
    return bookingsSummary({ bookings, customers, employees }, range);
  }

  async leadsSummary(range: DateRange): Promise<LeadsSummary> {
    const [leads, followUps] = await Promise.all([this.leads.findAll(), this.followUps.findAll()]);
    return leadsSummary(leads, followUps, range, this.today());
  }

  async stock(): Promise<StockSummary> {
    const [vehicles, bookings, leads] = await Promise.all([
      this.vehicles.findAll(),
      this.bookings.findAll(),
      this.leads.findAll(),
    ]);
    return stockSummary({ vehicles, bookings, leads });
  }

  async team(): Promise<TeamSummary> {
    const [employees, departments, attendance] = await Promise.all([
      this.employees.findAll(),
      this.departments.findAll(),
      this.attendance.findAll(),
    ]);
    return teamSummary(this.today(), employees, departments, attendance);
  }

  async tasks(permissions: readonly Permission[]): Promise<TasksSummary> {
    const [leads, followUps, testDrives, vehicles, bookings, invoices, payments, customers] = await Promise.all([
      this.leads.findAll(),
      this.followUps.findAll(),
      this.testDrives.findAll(),
      this.vehicles.findAll(),
      this.bookings.findAll(),
      this.invoices.findAll(),
      this.payments.findAll(),
      this.customers.findAll(),
    ]);
    return pendingTasks(
      { leads, followUps, testDrives, vehicles, bookings, invoices, payments, customers },
      this.today(),
      permissions,
    );
  }

  /** This month against its targets; each only when the role may read its records. */
  async targets(permissions: readonly Permission[]): Promise<MonthTargets> {
    const [bookings, testDrives, payments, gstRates] = await Promise.all([
      this.bookings.findAll(),
      this.testDrives.findAll(),
      this.payments.findAll(),
      this.gstRates.findAll(),
    ]);
    return monthTargets({ bookings, testDrives, payments, gstRates }, this.today(), permissions);
  }

  /** Daily activity; each series only when the role may read its records. */
  async activity(range: DateRange, permissions: readonly Permission[]): Promise<ActivitySummary> {
    const can = (permission: Permission) => permissions.includes(permission);
    const [leads, bookings, payments] = await Promise.all([
      can('leads:read') ? this.leads.findAll() : undefined,
      can('bookings:read') ? this.bookings.findAll() : undefined,
      can('invoices:read') ? this.payments.findAll() : undefined,
    ]);
    return dailyActivity({ leads, bookings, payments }, range);
  }
}
