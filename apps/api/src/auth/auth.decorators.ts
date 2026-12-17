import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { AuthUser, Permission } from '@erp/shared-types';
import type { AuthenticatedRequest } from './auth.types';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const PERMISSIONS_KEY = 'auth:permissions';

/** Allows a route (or every route of a controller) without signing in. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** The signed-in user must hold every listed permission. */
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

/** Injects the signed-in user into a route handler. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
