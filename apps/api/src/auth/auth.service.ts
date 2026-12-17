import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { AuthUser, DemoAccount, LoginResponse } from '@erp/shared-types';
import { appConfig } from '../config/configuration';
import { EmployeesRepository } from '../modules/employees/employees.repository';
import { RolesRepository } from '../modules/users/roles.repository';
import { UsersRepository, toUser, type UserRecord } from '../modules/users/users.repository';
import { verifyPassword } from './password';
import { TokenService, type TokenPayload } from './token.service';

const INVALID_CREDENTIALS = 'Incorrect email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly employees: EmployeesRepository,
    private readonly tokens: TokenService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async login(email: string, password: string): Promise<LoginResponse> {
    const record = await this.users.findByEmail(email);
    // Same message for an unknown email and a wrong password, so neither can be guessed separately.
    if (!record || !(await verifyPassword(password, record.passwordHash))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!record.active || !(await this.employeeActive(record))) {
      throw new UnauthorizedException('This account has been deactivated. Contact your administrator');
    }
    return this.startSession(record);
  }

  /** Sign in as a sample user without a password. Only when AUTH_DEMO_LOGIN is enabled. */
  async demoLogin(userId: string): Promise<LoginResponse> {
    this.assertDemoEnabled();
    const record = await this.users.findById(userId);
    if (!record || !record.active || !(await this.employeeActive(record))) throw new NotFoundException('That demo account is not available');
    return this.startSession(record);
  }

  async demoAccounts(): Promise<DemoAccount[]> {
    this.assertDemoEnabled();
    const [users, roles, employees] = await Promise.all([this.users.findAll(), this.roles.findAll(), this.employees.findAll()]);
    const inactiveEmployees = new Set(employees.filter((e) => e.status === 'inactive').map((e) => e.id));
    return users
      .filter((user) => user.active && !(user.employeeId && inactiveEmployees.has(user.employeeId)))
      .map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        roleName: roles.find((role) => role.id === user.role)?.name ?? user.role,
      }));
  }

  logout(token: TokenPayload): void {
    this.tokens.revoke(token);
  }

  /** The user with role details, or undefined if missing or inactive (the account or its employee). */
  async loadAuthUser(userId: string): Promise<AuthUser | undefined> {
    const record = await this.users.findById(userId);
    if (!record || !record.active || !(await this.employeeActive(record))) return undefined;
    const role = await this.roles.findById(record.role);
    return {
      ...toUser(record),
      roleName: role?.name ?? record.role,
      permissions: role ? [...role.permissions] : [],
    };
  }

  private async startSession(record: UserRecord): Promise<LoginResponse> {
    const user = await this.loadAuthUser(record.id);
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);
    const { token, expiresAt } = this.tokens.issue(record.id);
    return { token, expiresAt: expiresAt.toISOString(), user };
  }

  /** A staff account works only while its employee is active. Accounts without an employee are not affected. */
  private async employeeActive(record: UserRecord): Promise<boolean> {
    if (!record.employeeId) return true;
    return (await this.employees.findById(record.employeeId))?.status !== 'inactive';
  }

  private assertDemoEnabled(): void {
    // 404 rather than 403 so the endpoint looks absent when switched off.
    if (!this.config.auth.demoLogin) throw new NotFoundException('Demo login is disabled');
  }
}
