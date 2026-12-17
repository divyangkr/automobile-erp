import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@erp/shared-types';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from './auth.decorators';
import type { AuthenticatedRequest } from './auth.types';

/**
 * Global guard, runs after AuthGuard: checks @RequirePermissions(...) against the
 * permissions of the signed-in user's role. Routes without the decorator are
 * open to any signed-in user.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, targets) ?? [];
    if (required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const missing = required.filter((permission) => !user.permissions.includes(permission));
    if (missing.length > 0) {
      throw new ForbiddenException(`Your role (${user.roleName}) does not allow this action`);
    }
    return true;
  }
}
