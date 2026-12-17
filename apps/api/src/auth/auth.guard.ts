import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from './auth.decorators';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';
import { TokenService } from './token.service';

/**
 * Global guard: every route needs a valid `Authorization: Bearer <token>` header
 * unless it is marked @Public(). Loads the current user on each request, so a
 * deactivated user or a changed role takes effect immediately.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Please sign in to continue');

    const payload = this.tokens.verify(token);
    if (!payload) throw new UnauthorizedException('Your session has ended. Please sign in again');

    const user = await this.auth.loadAuthUser(payload.sub);
    if (!user) throw new UnauthorizedException('Your account is no longer active. Please sign in again');

    const authenticated = request as AuthenticatedRequest;
    authenticated.user = user;
    authenticated.token = payload;
    return true;
  }
}
