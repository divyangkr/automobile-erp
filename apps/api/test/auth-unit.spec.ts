import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, verifyPassword } from '../src/auth/password';
import { TokenService } from '../src/auth/token.service';
import { testConfig } from './helpers';

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const a = await hashPassword('Secret#123');
    const b = await hashPassword('Secret#123');
    assert.notEqual(a, b);
    assert.equal(await verifyPassword('Secret#123', a), true);
    assert.equal(await verifyPassword('wrong', a), false);
    assert.equal(await verifyPassword('Secret#123', 'not-a-hash'), false);
  });
});

describe('TokenService', () => {
  const config = testConfig({ runtimeDir: '' });

  it('issues tokens that verify', () => {
    const tokens = new TokenService(config);
    const { token } = tokens.issue('USR-0001');
    assert.equal(tokens.verify(token)?.sub, 'USR-0001');
  });

  it('rejects tampered, malformed and foreign tokens', () => {
    const tokens = new TokenService(config);
    const { token } = tokens.issue('USR-0001');
    const [body, signature] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'USR-0002', jti: 'x', iat: 0, exp: 9999999999 })).toString('base64url');
    assert.equal(tokens.verify(`${forged}.${signature}`), undefined);
    assert.equal(tokens.verify(`${body}.`), undefined);
    assert.equal(tokens.verify('garbage'), undefined);
    const other = new TokenService({ ...config, auth: { ...config.auth, tokenSecret: 'a-different-secret-value' } });
    assert.equal(other.verify(token), undefined);
  });

  it('rejects expired and revoked tokens', () => {
    const expired = new TokenService({ ...config, auth: { ...config.auth, tokenTtlSeconds: -1 } });
    assert.equal(expired.verify(expired.issue('USR-0001').token), undefined);

    const tokens = new TokenService(config);
    const { token } = tokens.issue('USR-0001');
    const payload = tokens.verify(token);
    assert.ok(payload);
    tokens.revoke(payload);
    assert.equal(tokens.verify(token), undefined);
  });
});
