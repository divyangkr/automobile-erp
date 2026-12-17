import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Role } from '@erp/shared-types';
import { SEED_DIR } from './helpers';
import { routes } from './routes';

describe('route access rules', () => {
  // Routes any signed-in user may call: they act on the caller's own session or filter by the caller's permissions
  // (the AI agents check each agent's permissions against the caller in the orchestrator).
  const SIGNED_IN_ONLY = ['GET /auth/me', 'POST /auth/logout', 'GET /dashboard/tasks', 'GET /dashboard/activity', 'GET /dashboard/targets', 'GET /crm/sales-executives', 'GET /ai/agents', 'POST /ai/chat',
    // A user's own notifications.
    'GET /notifications', 'POST /notifications/read-all', 'POST /notifications/:id/read',
    // AI-3: a user's own conversations (the service checks the owner and the agent's permissions).
    'POST /ai/conversations', 'GET /ai/conversations', 'GET /ai/conversations/:id', 'POST /ai/conversations/:id/messages', 'POST /ai/conversations/:id/messages/:messageId/confirm', 'POST /ai/conversations/:id/messages/:messageId/cancel', 'POST /ai/conversations/:id/end'];
  // The WhatsApp webhooks are called by Twilio and checked by signature instead (AI-4).
  const PUBLIC = ['GET /health', 'POST /auth/login', 'GET /auth/demo-accounts', 'POST /auth/demo-login', 'POST /whatsapp/webhook', 'POST /whatsapp/webhook/status'];

  it('every route either needs a permission, or is a known public or signed-in-only route', () => {
    const all = routes();
    assert.ok(all.length > 80, `found ${all.length} routes`);
    const open = all.filter((r) => !r.isPublic && r.permissions.length === 0).map((r) => r.route).sort();
    assert.deepEqual(open, [...SIGNED_IN_ONLY].sort());
    assert.deepEqual(all.filter((r) => r.isPublic).map((r) => r.route).sort(), [...PUBLIC].sort());
  });

  it('every change of data needs a write, delete or approve permission', () => {
    const changes = routes().filter((r) => !r.route.startsWith('GET') && !r.isPublic && !SIGNED_IN_ONLY.includes(r.route));
    const readOnly = changes.filter((r) => r.permissions.every((p) => p.endsWith(':read')));
    assert.deepEqual(readOnly.map((r) => r.route), []);
  });

  it('every delete needs a delete permission (administrators only)', () => {
    const deletes = routes().filter((r) => r.route.startsWith('DELETE'));
    assert.ok(deletes.length > 5);
    for (const r of deletes) {
      assert.ok(r.permissions.some((p) => p.endsWith(':delete') || p.endsWith(':approve')), `${r.route}: ${r.permissions.join(', ')}`);
    }
    const roles = JSON.parse(readFileSync(path.join(SEED_DIR, 'roles.json'), 'utf8')) as Role[];
    for (const role of roles.filter((r) => r.id !== 'admin')) {
      assert.deepEqual(role.permissions.filter((p) => /:(delete|approve)$/.test(p)), [], `${role.id} may not delete or approve`);
    }
  });
});
