import { Injectable } from '@nestjs/common';
import type { CrmSummary, LeadStatus, SalesExecutive } from '@erp/shared-types';
import { todayInIndia } from '../../common/dates';
import { EmployeesRepository } from '../employees/employees.repository';
import { SALES_DEPARTMENT_ID } from '../employees/employees.rules';
import { ACTIVE_LEAD_STATUSES } from './crm.rules';
import { CustomersRepository } from './customers.repository';
import { FollowUpsRepository } from './follow-ups.repository';
import { LeadsRepository } from './leads.repository';
import { TestDrivesRepository } from './test-drives.repository';

/** Counts for the CRM overview, and the list of people leads can be assigned to. */
@Injectable()
export class CrmOverviewService {
  constructor(
    private readonly leads: LeadsRepository,
    private readonly customers: CustomersRepository,
    private readonly followUps: FollowUpsRepository,
    private readonly testDrives: TestDrivesRepository,
    private readonly employees: EmployeesRepository,
  ) {}

  async summary(): Promise<CrmSummary> {
    const [leads, customers, followUps, testDrives] = await Promise.all([
      this.leads.findAll(),
      this.customers.findAll(),
      this.followUps.findAll(),
      this.testDrives.findAll(),
    ]);
    const today = todayInIndia();
    const leadsByStatus: Record<LeadStatus, number> = { new: 0, contacted: 0, interested: 0, converted: 0, lost: 0 };
    for (const lead of leads) leadsByStatus[lead.status] += 1;
    const pending = followUps.filter((f) => f.status === 'pending');
    const scheduled = testDrives.filter((t) => t.status === 'scheduled');

    return {
      today,
      activeLeads: ACTIVE_LEAD_STATUSES.reduce((sum, status) => sum + leadsByStatus[status], 0),
      leadsByStatus,
      newLeadsThisMonth: leads.filter((l) => l.enquiryDate.slice(0, 7) === today.slice(0, 7)).length,
      customers: customers.length,
      followUps: {
        overdue: pending.filter((f) => f.dueOn < today).length,
        dueToday: pending.filter((f) => f.dueOn === today).length,
        upcoming: pending.filter((f) => f.dueOn > today).length,
      },
      testDrives: {
        today: scheduled.filter((t) => t.scheduledOn === today).length,
        upcoming: scheduled.filter((t) => t.scheduledOn > today).length,
      },
    };
  }

  /** Active employees of the sales department. */
  async salesExecutives(): Promise<SalesExecutive[]> {
    return (await this.employees.findAll())
      .map((e) => ({ id: e.id, fullName: e.fullName, assignable: e.departmentId === SALES_DEPARTMENT_ID && e.status === 'active' }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }
}
