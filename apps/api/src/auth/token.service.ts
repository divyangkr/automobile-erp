import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { appConfig } from '../config/configuration';

export interface TokenPayload {
  /** User id. */
  sub: string;
  /** Token id, used to revoke the token on logout. */
  jti: string;
  /** Issued at / expires at, in seconds since the epoch. */
  iat: number;
  exp: number;
}

/**
 * Issues and checks signed bearer tokens: "<payload>.<signature>", both base64url,
 * signed with HMAC-SHA256. A minimal stand-in for JWT that needs no extra package.
 *
 * Logout adds the token id to an in-memory deny list until the token expires.
 * The list is cleared when the API restarts; tokens still expire on schedule.
 */
@Injectable()
export class TokenService {
  private readonly revoked = new Map<string, number>();

  constructor(@Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>) {}

  issue(userId: string): { token: string; expiresAt: Date } {
    const now = Math.floor(Date.now() / 1000);
    const payload: TokenPayload = { sub: userId, jti: randomUUID(), iat: now, exp: now + this.config.auth.tokenTtlSeconds };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return { token: `${body}.${this.sign(body)}`, expiresAt: new Date(payload.exp * 1000) };
  }

  /** Returns the payload of a valid, unexpired, unrevoked token; otherwise undefined. */
  verify(token: string): TokenPayload | undefined {
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra !== undefined) return undefined;

    const expected = Buffer.from(this.sign(body));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined;

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    } catch {
      return undefined;
    }
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || typeof payload.jti !== 'string') {
      return undefined;
    }
    if (payload.exp <= Math.floor(Date.now() / 1000)) return undefined;
    if (this.revoked.has(payload.jti)) return undefined;
    return payload;
  }

  revoke(payload: TokenPayload): void {
    const now = Math.floor(Date.now() / 1000);
    for (const [jti, exp] of this.revoked) if (exp <= now) this.revoked.delete(jti);
    this.revoked.set(payload.jti, payload.exp);
  }

  private sign(body: string): string {
    return createHmac('sha256', this.config.auth.tokenSecret).update(body).digest('base64url');
  }
}
