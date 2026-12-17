import type { Request } from 'express';
import type { AuthUser } from '@erp/shared-types';
import type { TokenPayload } from './token.service';

/** A request that passed the AuthGuard. */
export interface AuthenticatedRequest extends Request {
  user: AuthUser;
  token: TokenPayload;
}
