import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser, CreateUserRequest, User } from '@erp/shared-types';
import { hashPassword } from '../../auth/password';
import { assertExists } from '../../common/data/crud.service';
import { FieldConflictException, ValidationException } from '../../common/validation/validation.exception';
import { EmployeesRepository } from '../employees/employees.repository';
import { RolesRepository } from './roles.repository';
import { toUser, UsersRepository, type UserRecord } from './users.repository';

/** User accounts. Passwords are hashed here and never returned. */
@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly employees: EmployeesRepository,
  ) {}

  async findAll(): Promise<User[]> {
    return (await this.users.findAll()).map(toUser);
  }

  async findOne(id: string): Promise<User> {
    return toUser(await this.getRecord(id));
  }

  async create(input: CreateUserRequest): Promise<User> {
    await this.checkReferences(input);
    await this.checkEmployeeLink(input.employeeId, input.active ?? true, 'employeeId');
    await this.assertEmailUnique(input.email);
    const { password, ...rest } = input;
    const record = await this.users.create({
      ...rest,
      active: input.active ?? true,
      passwordHash: await hashPassword(password),
    });
    return toUser(record);
  }

  async update(id: string, changes: Partial<CreateUserRequest>, currentUser: AuthUser): Promise<User> {
    const existing = await this.getRecord(id);
    if (id === currentUser.id) {
      if (changes.active === false) throw ValidationException.forField('active', 'You cannot deactivate your own account');
      if (changes.role !== undefined && changes.role !== currentUser.role) {
        throw ValidationException.forField('role', 'You cannot change your own role');
      }
    }
    await this.checkReferences(changes);
    const employeeId = 'employeeId' in changes ? (changes.employeeId ?? undefined) : existing.employeeId;
    await this.checkEmployeeLink(employeeId, changes.active ?? existing.active, 'employeeId' in changes ? 'employeeId' : 'active', id);
    if (changes.email !== undefined) await this.assertEmailUnique(changes.email, id);

    const { password, ...rest } = changes;
    const update: Partial<Omit<UserRecord, 'id' | 'createdAt' | 'updatedAt'>> = { ...rest };
    if (password !== undefined) update.passwordHash = await hashPassword(password);

    const updated = await this.users.update(id, update);
    if (!updated) throw new NotFoundException(`User ${id} was not found`);
    return toUser(updated);
  }

  async remove(id: string, currentUser: AuthUser): Promise<void> {
    if (id === currentUser.id) throw ValidationException.forField('id', 'You cannot delete your own account');
    if (!(await this.users.delete(id))) throw new NotFoundException(`User ${id} was not found`);
  }

  private async getRecord(id: string): Promise<UserRecord> {
    const record = await this.users.findById(id);
    if (!record) throw new NotFoundException(`User ${id} was not found`);
    return record;
  }

  private async checkReferences(data: Partial<CreateUserRequest>): Promise<void> {
    await assertExists(this.roles, data.role, 'role', 'Role');
    await assertExists(this.employees, data.employeeId, 'employeeId', 'Employee');
  }

  /**
   * Application access for staff: an employee has at most one account, and an active account needs an active
   * employee (inactive employees cannot be given access).
   */
  private async checkEmployeeLink(employeeId: string | undefined, active: boolean, field: string, exceptUserId?: string): Promise<void> {
    if (!employeeId) return;
    const employee = await this.employees.findById(employeeId);
    if (active && employee?.status === 'inactive') {
      throw ValidationException.forField(field, `${employee.fullName} is an inactive employee and cannot be given application access`);
    }
    const other = (await this.users.findAll()).find((u) => u.employeeId === employeeId && u.id !== exceptUserId);
    if (other) throw new FieldConflictException('employeeId', `${employee?.fullName ?? employeeId} already has the account ${other.email}`);
  }

  private async assertEmailUnique(email: string, exceptId?: string): Promise<void> {
    const existing = await this.users.findByEmail(email);
    if (existing && existing.id !== exceptId) throw new ConflictException(`A user with email ${email} already exists`);
  }
}
