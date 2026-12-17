import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateDepartmentRequest, Department, DepartmentView, UpdateDepartmentRequest } from '@erp/shared-types';
import { FieldConflictException } from '../../common/validation/validation.exception';
import { DepartmentsRepository } from './departments.repository';
import { EmployeesRepository } from './employees.repository';
import { SALES_DEPARTMENT_ID } from './employees.rules';

/** Departments: unique names; deleted only when no employee belongs to them. */
@Injectable()
export class DepartmentsService {
  constructor(
    private readonly departments: DepartmentsRepository,
    private readonly employees: EmployeesRepository,
  ) {}

  async list(): Promise<DepartmentView[]> {
    const [departments, employees] = await Promise.all([this.departments.findAll(), this.employees.findAll()]);
    return departments
      .map((d) => {
        const members = employees.filter((e) => e.departmentId === d.id);
        return {
          ...d,
          activeEmployees: members.filter((e) => e.status === 'active').length,
          inactiveEmployees: members.filter((e) => e.status === 'inactive').length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async create(input: CreateDepartmentRequest): Promise<Department> {
    await this.assertNameFree(input.name);
    return this.departments.create({ ...input, name: input.name.trim() });
  }

  async update(id: string, changes: UpdateDepartmentRequest): Promise<Department> {
    await this.getRecord(id);
    if (changes.name) await this.assertNameFree(changes.name, id);
    const updated = await this.departments.update(id, {
      ...(changes.name ? { name: changes.name.trim() } : {}),
      ...('description' in changes ? { description: changes.description ?? undefined } : {}),
    });
    return updated!;
  }

  async remove(id: string): Promise<void> {
    const department = await this.getRecord(id);
    if (id === SALES_DEPARTMENT_ID) throw new ConflictException('The Sales department is used for sales executives and cannot be deleted');
    const members = (await this.employees.findAll()).filter((e) => e.departmentId === id).length;
    if (members > 0) {
      throw new ConflictException(`${department.name} has ${members} ${members === 1 ? 'employee' : 'employees'}. Move them to another department first`);
    }
    await this.departments.delete(id);
  }

  private async getRecord(id: string): Promise<Department> {
    const department = await this.departments.findById(id);
    if (!department) throw new NotFoundException(`Department ${id} was not found`);
    return department;
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = (await this.departments.findAll()).find((d) => d.id !== exceptId && d.name.toLowerCase() === name.trim().toLowerCase());
    if (clash) throw new FieldConflictException('name', `There is already a ${clash.name} department`);
  }
}
