import type { Employee } from '@erp/shared-types';
import type { Repository } from '../../common/data/repository';
import { ValidationException } from '../../common/validation/validation.exception';

/**
 * Employee rules other modules use. The Sales department is seeded with this id; its active employees are the
 * sales executives offered in CRM and Sales. It cannot be deleted.
 */
export const SALES_DEPARTMENT_ID = 'DEP-0002';

/**
 * New work (a lead, follow-up, test drive, quotation, booking or handover) can only go to an active employee.
 * `current` is the value already on the record: keeping an existing assignment is allowed even if that employee
 * has since become inactive, so old records can still be edited.
 */
export async function assertActiveEmployee(
  employees: Repository<Employee>,
  id: string | null | undefined,
  field: string,
  current?: string,
): Promise<void> {
  if (!id || id === current) return;
  const employee = await employees.findById(id);
  if (!employee) throw ValidationException.forField(field, `Employee ${id} does not exist`);
  if (employee.status !== 'active') {
    throw ValidationException.forField(field, `${employee.fullName} is inactive and cannot be given new work`);
  }
}
