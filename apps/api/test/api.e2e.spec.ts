import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type {
  ApiErrorResponse,
  ApiListResponse,
  ApiResponse,
  AuthUser,
  BookingDetail,
  BookingView,
  BookingsSummary,
  CatalogueItem,
  CompleteFollowUpResponse,
  ConvertLeadResponse,
  CrmSummary,
  Customer,
  AttendanceSummary,
  AttendanceView,
  DemoAccount,
  DepartmentView,
  EmployeeDetail,
  EmployeeView,
  Expense,
  FinanceSummary,
  GstRate,
  InvoiceableBooking,
  InvoiceDetail,
  InvoiceView,
  FollowUp,
  FollowUpView,
  InventorySummary,
  LeadView,
  LeadsSummary,
  LoginResponse,
  Payment,
  PaymentView,
  PurchaseOrderDetail,
  PurchaseOrderView,
  PurchasePlanRow,
  QuotationView,
  RegistrationCandidate,
  RegistrationDetail,
  RegistrationIntegrationStatus,
  RegistrationView,
  SalesExecutive,
  SalesOverview,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TeamSummary,
  TestDrive,
  TestDriveView,
  User,
  VariantView,
  Vehicle,
  VehicleDetail,
  VehicleView,
} from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { todayInIndia } from '../src/common/dates';
import { makeTempDir, SEED_DIR } from './helpers';
import { integrityProblems, loadDataSet } from './integrity';

/**
 * End-to-end tests: the real AppModule on a random port, with data in a temporary
 * folder copied from mock-data/. Requests use the global fetch.
 */
describe('API (end to end)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let cleanup: () => Promise<void>;
  let dataDir = '';
  const tokens: Record<'admin' | 'sales' | 'inventory' | 'accounts', string> = { admin: '', sales: '', inventory: '', accounts: '' };

  async function call<T>(method: string, path: string, options: { token?: string; body?: unknown; rawBody?: string } = {}) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    let body: string | undefined;
    if (options.rawBody !== undefined || options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = options.rawBody ?? JSON.stringify(options.body);
    }
    const response = await fetch(`${baseUrl}${path}`, { method, headers, body });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
  }

  async function login(email: string, password = 'Demo@123'): Promise<string> {
    const res = await call<ApiResponse<LoginResponse>>('POST', '/auth/login', { body: { email, password } });
    assert.equal(res.status, 200, `login as ${email}`);
    return res.body.data.token;
  }

  before(async () => {
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    dataDir = temp.dir;
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    process.env.AUTH_DEMO_LOGIN = 'true';

    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.listen(0);
    baseUrl = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;

    tokens.admin = await login('admin@demomotors.in');
    tokens.sales = await login('priya.sharma@demomotors.in');
    tokens.inventory = await login('amit.patil@demomotors.in');
    tokens.accounts = await login('sneha.iyer@demomotors.in');
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  describe('Phase 1 behaviour', () => {
    it('GET /health stays public and unwrapped', async () => {
      const res = await call<{ status: string }>('GET', '/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'ok');
    });

    it('responses carry basic security headers and hide the framework', async () => {
      const response = await fetch(`${baseUrl}/health`);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-powered-by'), null);
    });

    it('unknown routes return a 404 ApiErrorResponse', async () => {
      const res = await call<ApiErrorResponse>('GET', '/does-not-exist', { token: tokens.admin });
      assert.equal(res.status, 404);
      assert.equal(res.body.statusCode, 404);
      assert.equal(res.body.path, '/api/does-not-exist');
    });
  });

  describe('authentication', () => {
    it('rejects requests without a token', async () => {
      const res = await call<ApiErrorResponse>('GET', '/crm/customers');
      assert.equal(res.status, 401);
      assert.equal(res.body.message, 'Please sign in to continue');
    });

    it('rejects a wrong password and an unknown email with the same message', async () => {
      const wrong = await call<ApiErrorResponse>('POST', '/auth/login', { body: { email: 'admin@demomotors.in', password: 'nope' } });
      const unknown = await call<ApiErrorResponse>('POST', '/auth/login', { body: { email: 'nobody@demomotors.in', password: 'nope' } });
      assert.equal(wrong.status, 401);
      assert.equal(unknown.status, 401);
      assert.equal(wrong.body.message, unknown.body.message);
    });

    it('rejects deactivated users', async () => {
      const res = await call<ApiErrorResponse>('POST', '/auth/login', { body: { email: 'vikram.joshi@demomotors.in', password: 'Demo@123' } });
      assert.equal(res.status, 401);
      assert.match(res.body.message, /deactivated/);
    });

    it('returns the user with role permissions, and never the password hash', async () => {
      const res = await call<ApiResponse<AuthUser>>('GET', '/auth/me', { token: tokens.sales });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.role, 'sales_executive');
      assert.ok(res.body.data.permissions.includes('customers:write'));
      assert.ok(!res.body.data.permissions.includes('vehicles:write'));
      assert.ok(!('passwordHash' in res.body.data));
    });

    it('lists demo accounts (active users only) and signs in without a password', async () => {
      const accounts = await call<ApiListResponse<DemoAccount>>('GET', '/auth/demo-accounts');
      assert.equal(accounts.status, 200);
      assert.equal(accounts.body.data.length, 4);
      const inventory = accounts.body.data.find((a) => a.role === 'inventory_manager');
      assert.ok(inventory);
      const res = await call<ApiResponse<LoginResponse>>('POST', '/auth/demo-login', { body: { userId: inventory.id } });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.user.roleName, 'Inventory Manager');
    });

    it('logout revokes the token', async () => {
      const token = await login('sneha.iyer@demomotors.in');
      assert.equal((await call('POST', '/auth/logout', { token })).status, 204);
      assert.equal((await call('GET', '/auth/me', { token })).status, 401);
    });
  });

  describe('role-based access', () => {
    const cases: Array<[keyof typeof tokens, string, string, number]> = [
      ['sales', 'GET', '/crm/customers', 200],
      ['sales', 'GET', '/inventory/vehicles', 200],
      ['sales', 'POST', '/inventory/vehicles', 403],
      ['sales', 'GET', '/finance/invoices', 403],
      ['sales', 'GET', '/employees', 403],
      ['sales', 'GET', '/admin/users', 403],
      ['inventory', 'GET', '/sales/bookings', 200],
      ['inventory', 'GET', '/crm/leads', 403],
      ['inventory', 'GET', '/crm/follow-ups', 403],
      ['inventory', 'GET', '/crm/test-drives', 403],
      ['accounts', 'GET', '/crm/leads', 403],
      ['accounts', 'POST', '/crm/leads/LEAD-0016/convert', 403],
      ['sales', 'DELETE', '/crm/leads/LEAD-0017', 403],
      ['sales', 'DELETE', '/crm/follow-ups/FUP-0001', 403],
      ['accounts', 'GET', '/finance/payments', 200],
      ['accounts', 'GET', '/crm/customers', 200],
      ['accounts', 'POST', '/crm/customers', 403],
      ['accounts', 'POST', '/finance/gst-rates', 403],
      ['sales', 'GET', '/finance/expenses', 403],
      ['inventory', 'GET', '/finance/summary', 403],
      ['inventory', 'GET', '/finance/forecast', 403],
      ['sales', 'GET', '/finance/tasks', 403],
      ['accounts', 'DELETE', '/finance/expenses/EXP-0001', 403],
      ['inventory', 'GET', '/sales/quotations', 200],
      ['accounts', 'POST', '/sales/quotations', 403],
      ['sales', 'POST', '/sales/bookings/BKG-0016/allocate', 403],
      ['sales', 'POST', '/sales/bookings/BKG-0013/payments', 403],
      ['accounts', 'POST', '/sales/bookings/BKG-0013/adjustments', 403],
      ['inventory', 'POST', '/sales/bookings/BKG-0013/cancel', 403],
      ['admin', 'GET', '/employees', 200],
      ['sales', 'GET', '/employees/attendance', 403],
      ['accounts', 'POST', '/employees/departments', 403],
      ['inventory', 'GET', '/dashboard/team', 403],
      ['admin', 'GET', '/admin/roles', 200],
    ];
    for (const [who, method, path, expected] of cases) {
      it(`${who}: ${method} ${path} → ${expected}`, async () => {
        const res = await call<ApiErrorResponse>(method, path, { token: tokens[who], body: method === 'POST' ? {} : undefined });
        assert.equal(res.status, expected);
        if (expected === 403) assert.match(res.body.message, /does not allow/);
      });
    }
  });

  describe('CRUD through the API', () => {
    it('creates, reads, updates and deletes a customer', async () => {
      const created = await call<ApiResponse<Customer>>('POST', '/crm/customers', {
        token: tokens.sales,
        body: { fullName: 'Rohan Verma', phone: '98765 43210', email: 'Rohan@Example.in' },
      });
      assert.equal(created.status, 201);
      const id = created.body.data.id;
      assert.match(id, /^CUS-\d{4}$/);
      assert.equal(created.body.data.phone, '9876543210');

      const list = await call<ApiListResponse<Customer>>('GET', '/crm/customers', { token: tokens.sales });
      assert.equal(list.body.meta.total, list.body.data.length);
      assert.ok(list.body.data.some((c) => c.id === id));

      const updated = await call<ApiResponse<Customer>>('PATCH', `/crm/customers/${id}`, { token: tokens.sales, body: { city: 'Pune', email: null } });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.data.city, 'Pune');
      assert.equal(updated.body.data.email, undefined);

      assert.equal((await call('DELETE', `/crm/customers/${id}`, { token: tokens.sales })).status, 403, 'only admin deletes');
      assert.equal((await call('DELETE', `/crm/customers/${id}`, { token: tokens.admin })).status, 204);
      assert.equal((await call('GET', `/crm/customers/${id}`, { token: tokens.sales })).status, 404);
    });

    it('rejects a duplicate VIN with 409 on the VIN field', async () => {
      const body = { variantId: 'VAR-0004', vin: 'MA1HB21LXRK100002', engineNumber: 'NVKPTEST000001', colour: 'Fiery Red' };
      const res = await call<ApiErrorResponse>('POST', '/inventory/vehicles', { token: tokens.inventory, body });
      assert.equal(res.status, 409);
      assert.equal(res.body.details?.[0]?.field, 'vin');
    });
  });

  describe('validation and errors', () => {
    it('returns field details for invalid bodies', async () => {
      const res = await call<ApiErrorResponse>('POST', '/crm/customers', { token: tokens.sales, body: { fullName: 'A', phone: '123', extra: 1 } });
      assert.equal(res.status, 400);
      const fields = (res.body.details ?? []).map((d) => d.field).sort();
      assert.deepEqual(fields, ['extra', 'fullName', 'phone']);
    });

    it('rejects references to records that do not exist', async () => {
      const res = await call<ApiErrorResponse>('POST', '/crm/leads', {
        token: tokens.sales,
        body: { fullName: 'Ravi Kumar', phone: '9800000001', customerId: 'CUS-0999', source: 'phone', status: 'new', enquiryDate: '2026-12-01' },
      });
      assert.equal(res.status, 400);
      assert.deepEqual(res.body.details, [{ field: 'customerId', message: 'Customer CUS-0999 does not exist' }]);
    });

    it('returns a readable message for malformed JSON', async () => {
      const res = await call<ApiErrorResponse>('POST', '/crm/customers', { token: tokens.sales, rawBody: '{bad' });
      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'The request body is not valid JSON');
    });
  });

  describe('dashboard', () => {
    const NOVEMBER = 'from=2026-11-01&to=2026-11-30';

    it('sales summary counts completed sales and revenue excluding GST for the range', async () => {
      const res = await call<ApiResponse<SalesSummary>>('GET', `/dashboard/sales?${NOVEMBER}`, { token: tokens.accounts });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data.range, { from: '2026-11-01', to: '2026-11-30' });
      assert.equal(res.body.data.salesCount, 3, 'bookings delivered in November');
      // Taxable value at the per-model rates: Sedan hybrid 40%, Compact SUV electric 5%, Hatchback 18%.
      assert.equal(res.body.data.revenue, 34_09_464);
      assert.equal(res.body.data.gstAmount, 6_47_536);
      assert.equal(res.body.data.recentSales.length, 3);
      assert.ok(res.body.data.recentSales.every((s) => s.deliveredOn.startsWith('2026-11')));

      const wide = await call<ApiResponse<SalesSummary>>('GET', '/dashboard/sales?from=2026-09-01&to=2026-12-31', { token: tokens.admin });
      assert.equal(wide.body.data.salesCount, 11, 'cancelled and undelivered bookings are not sales');
      assert.equal(wide.body.data.recentSales.length, 8, 'recent list is capped');
    });

    it('bookings and leads summaries respond to the range; active leads do not', async () => {
      const bookings = await call<ApiResponse<BookingsSummary>>('GET', `/dashboard/bookings?${NOVEMBER}`, { token: tokens.inventory });
      assert.equal(bookings.status, 200);
      assert.equal(bookings.body.data.bookingsCount, 7);

      const november = await call<ApiResponse<LeadsSummary>>('GET', `/dashboard/leads?${NOVEMBER}`, { token: tokens.sales });
      const empty = await call<ApiResponse<LeadsSummary>>('GET', '/dashboard/leads?from=2020-01-01&to=2020-01-31', { token: tokens.sales });
      assert.equal(november.body.data.newLeads, 9);
      assert.equal(empty.body.data.newLeads, 0);
      assert.equal(november.body.data.activeLeads, 9);
      assert.equal(empty.body.data.activeLeads, 9);
    });

    it('stock summary counts only in-stock vehicles and flags low stock and high demand', async () => {
      const res = await call<ApiResponse<StockSummary>>('GET', '/dashboard/stock', { token: tokens.inventory });
      assert.equal(res.status, 200);
      const { inStock, inTransit, awaitingInspection, allotted, models } = res.body.data;
      assert.deepEqual({ inStock, inTransit, awaitingInspection, allotted }, { inStock: 41, inTransit: 4, awaitingInspection: 2, allotted: 3 });
      const flags = Object.fromEntries(models.map((m) => [m.model, [m.lowStock, m.highDemand]]));
      assert.deepEqual(flags['Compact SUV'], [false, true]);
      assert.deepEqual(flags['Hatchback'], [false, false]);
      assert.deepEqual(flags['Mid-size SUV'], [false, true]);
      assert.deepEqual(flags['Sedan'], [false, false]);
    });

    it('pending tasks are filtered to what each role can act on', async () => {
      const counts: Record<string, number> = {};
      for (const who of ['admin', 'sales', 'inventory', 'accounts'] as const) {
        const res = await call<ApiResponse<TasksSummary>>('GET', '/dashboard/tasks', { token: tokens[who] });
        assert.equal(res.status, 200);
        counts[who] = res.body.data.total;
      }
      assert.deepEqual(counts, { admin: 21, sales: 14, inventory: 4, accounts: 3 });
    });

    it('each section needs read access to its records', async () => {
      assert.equal((await call('GET', '/dashboard/sales', { token: tokens.sales })).status, 403);
      assert.equal((await call('GET', '/dashboard/stock', { token: tokens.accounts })).status, 403);
      assert.equal((await call('GET', '/dashboard/leads', { token: tokens.inventory })).status, 403);
      assert.equal((await call('GET', '/dashboard/tasks')).status, 401);
    });

    it('rejects invalid date ranges with field details', async () => {
      const bad = await call<ApiErrorResponse>('GET', '/dashboard/sales?from=2026-13-01', { token: tokens.admin });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.details?.[0]?.field, 'from');
      const reversed = await call<ApiErrorResponse>('GET', '/dashboard/bookings?from=2026-12-31&to=2026-12-01', { token: tokens.admin });
      assert.equal(reversed.status, 400);
      assert.equal(reversed.body.details?.[0]?.message, 'From date must be on or before the to date');
    });

    it('defaults to month to date when no range is given', async () => {
      const res = await call<ApiResponse<BookingsSummary>>('GET', '/dashboard/bookings', { token: tokens.admin });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.range.from.slice(8), '01');
      assert.ok(res.body.data.range.from <= res.body.data.range.to);
    });
  });

  describe('CRM', () => {
    const today = todayInIndia();
    const FUTURE = '2030-01-15';
    const leadBody = (extra: Record<string, unknown> = {}) => ({
      fullName: 'Ravi Kumar', phone: '9800000001', source: 'walk_in', status: 'new', enquiryDate: today, modelOfInterest: 'Sedan VX', ...extra,
    });
    const leadsCount = async (query: string) =>
      (await call<ApiListResponse<LeadView>>('GET', `/crm/leads?${query}`, { token: tokens.sales })).body.meta.total;

    it('lists leads with search and filters', async () => {
      assert.equal(await leadsCount('status=interested'), 6);
      assert.equal(await leadsCount('assignedToId=unassigned'), 1);
      assert.equal(await leadsCount('search=neha'), 1);
      assert.equal(await leadsCount('search=98765 01021'), 1, 'phone search ignores spaces');
      const bad = await call<ApiErrorResponse>('GET', '/crm/leads?status=won', { token: tokens.sales });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.details?.[0]?.field, 'status');
    });

    it('a lead needs a name and a phone or email; converted cannot be set directly', async () => {
      const noContact = await call<ApiErrorResponse>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ phone: undefined }) });
      assert.equal(noContact.status, 400);
      assert.deepEqual(noContact.body.details?.map((d) => d.field), ['phone', 'email']);
      const converted = await call<ApiErrorResponse>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ status: 'converted' }) });
      assert.equal(converted.status, 400);
      const emailOnly = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ phone: undefined, email: 'ravi@example.in' }),
      });
      assert.equal(emailOnly.status, 201);
      const patch = await call<ApiErrorResponse>('PATCH', `/crm/leads/${emailOnly.body.data.id}`, { token: tokens.sales, body: { status: 'converted' } });
      assert.equal(patch.status, 400);
      assert.match(patch.body.details?.[0]?.message ?? '', /Convert to customer/);
    });

    it('creating a lead with a known phone links it to that customer and can schedule the first follow-up', async () => {
      const res = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ fullName: 'Farhan S.', phone: '98765 01003', nextFollowUpOn: FUTURE }),
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.customerId, 'CUS-0003');
      assert.equal(res.body.data.nextFollowUpOn, FUTURE);
    });

    it('converts a lead without duplicating customers, and keeps its history', async () => {
      const before = (await call<ApiListResponse<Customer>>('GET', '/crm/customers', { token: tokens.sales })).body.meta.total;

      // A prospect whose phone matches an existing customer is linked, not duplicated.
      const repeat = await call<ApiResponse<LeadView>>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ phone: '9876501007' }) });
      const linked = await call<ApiResponse<ConvertLeadResponse>>('POST', `/crm/leads/${repeat.body.data.id}/convert`, { token: tokens.sales });
      assert.equal(linked.status, 200);
      assert.equal(linked.body.data.customerCreated, false);
      assert.equal(linked.body.data.customer.id, 'CUS-0007');

      // A new prospect becomes a new customer.
      const fresh = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ fullName: 'Meghna Rao', phone: '9800000042', nextFollowUpOn: FUTURE }),
      });
      const created = await call<ApiResponse<ConvertLeadResponse>>('POST', `/crm/leads/${fresh.body.data.id}/convert`, { token: tokens.sales });
      assert.equal(created.body.data.customerCreated, true);
      assert.equal(created.body.data.lead.status, 'converted');
      assert.equal(created.body.data.lead.convertedOn, today);
      const after = (await call<ApiListResponse<Customer>>('GET', '/crm/customers', { token: tokens.sales })).body.meta.total;
      assert.equal(after, before + 1);

      const again = await call<ApiErrorResponse>('POST', `/crm/leads/${fresh.body.data.id}/convert`, { token: tokens.sales });
      assert.equal(again.status, 409);

      // History: the lead's follow-up now shows on the customer profile, and the lead cannot be deleted.
      const history = await call<ApiListResponse<FollowUpView>>('GET', `/crm/follow-ups?customerId=${created.body.data.customer.id}`, { token: tokens.sales });
      assert.equal(history.body.meta.total, 1);
      assert.equal(history.body.data[0].leadId, fresh.body.data.id);
      const remove = await call('DELETE', `/crm/leads/${fresh.body.data.id}`, { token: tokens.admin });
      assert.equal(remove.status, 409);
    });

    it('a lead without a phone cannot be converted until one is added', async () => {
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ phone: undefined, email: 'no.phone@example.in' }),
      });
      const res = await call<ApiErrorResponse>('POST', `/crm/leads/${lead.body.data.id}/convert`, { token: tokens.sales });
      assert.equal(res.status, 400);
      assert.equal(res.body.details?.[0]?.field, 'phone');
    });

    it('follow-ups: schedule, reject past dates, complete with an outcome and schedule the next', async () => {
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ phone: '9800000077' }) });
      const leadId = lead.body.data.id;
      const past = await call<ApiErrorResponse>('POST', '/crm/follow-ups', {
        token: tokens.sales, body: { leadId, dueOn: '2020-01-01', channel: 'call' },
      });
      assert.equal(past.status, 400);
      const none = await call<ApiErrorResponse>('POST', '/crm/follow-ups', { token: tokens.sales, body: { dueOn: FUTURE, channel: 'call' } });
      assert.equal(none.status, 400, 'must belong to a lead or customer');

      const created = await call<ApiResponse<FollowUp>>('POST', '/crm/follow-ups', {
        token: tokens.sales, body: { leadId, dueOn: today, channel: 'whatsapp', purpose: 'Share brochure' },
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.status, 'pending');

      const noOutcome = await call<ApiErrorResponse>('POST', `/crm/follow-ups/${created.body.data.id}/complete`, { token: tokens.sales, body: {} });
      assert.equal(noOutcome.status, 400);
      const done = await call<ApiResponse<CompleteFollowUpResponse>>('POST', `/crm/follow-ups/${created.body.data.id}/complete`, {
        token: tokens.sales, body: { outcome: 'Brochure sent; call back next month', nextFollowUpOn: FUTURE },
      });
      assert.equal(done.status, 200);
      assert.equal(done.body.data.completed.status, 'completed');
      assert.equal(done.body.data.completed.completedOn, today);
      assert.equal(done.body.data.next?.dueOn, FUTURE);
      assert.equal((await call<ApiResponse<LeadView>>('GET', `/crm/leads/${leadId}`, { token: tokens.sales })).body.data.status, 'contacted');

      const twice = await call('POST', `/crm/follow-ups/${created.body.data.id}/complete`, { token: tokens.sales, body: { outcome: 'Again' } });
      assert.equal(twice.status, 400);

      const overdue = await call<ApiListResponse<FollowUpView>>('GET', '/crm/follow-ups?when=overdue', { token: tokens.sales });
      assert.ok(overdue.body.data.every((f) => f.status === 'pending' && f.dueOn < today));
    });

    it('marking a lead lost cancels its open follow-ups and blocks new ones', async () => {
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ phone: '9800000088', nextFollowUpOn: FUTURE }),
      });
      const leadId = lead.body.data.id;
      await call('PATCH', `/crm/leads/${leadId}`, { token: tokens.sales, body: { status: 'lost' } });
      const followUps = await call<ApiListResponse<FollowUpView>>('GET', `/crm/follow-ups?leadId=${leadId}`, { token: tokens.sales });
      assert.deepEqual(followUps.body.data.map((f) => f.status), ['cancelled']);
      const blocked = await call('POST', '/crm/follow-ups', { token: tokens.sales, body: { leadId, dueOn: FUTURE, channel: 'call' } });
      assert.equal(blocked.status, 400);
    });

    it('test drives: vehicle must be in stock, no double booking, completion updates the lead', async () => {
      const vehicles = await call<ApiListResponse<Vehicle>>('GET', '/inventory/vehicles', { token: tokens.sales });
      const inStock = vehicles.body.data.find((v) => v.status === 'in_stock' && v.model === 'MPV')!;
      const sold = vehicles.body.data.find((v) => v.status === 'sold')!;
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ phone: '9800000099' }) });
      const base = { leadId: lead.body.data.id, scheduledOn: today, scheduledTime: '18:30', salesExecutiveId: 'EMP-0002' };

      const notInStock = await call<ApiErrorResponse>('POST', '/crm/test-drives', { token: tokens.sales, body: { ...base, vehicleId: sold.id } });
      assert.equal(notInStock.status, 400);
      assert.equal(notInStock.body.details?.[0]?.field, 'vehicleId');
      const badTime = await call<ApiErrorResponse>('POST', '/crm/test-drives', {
        token: tokens.sales, body: { ...base, vehicleId: inStock.id, scheduledTime: '25:00' },
      });
      assert.equal(badTime.status, 400);

      const created = await call<ApiResponse<TestDrive>>('POST', '/crm/test-drives', { token: tokens.sales, body: { ...base, vehicleId: inStock.id } });
      assert.equal(created.status, 201);
      const clash = await call<ApiErrorResponse>('POST', '/crm/test-drives', { token: tokens.sales, body: { ...base, vehicleId: inStock.id } });
      assert.equal(clash.status, 409);
      assert.equal(clash.body.details?.[0]?.field, 'scheduledTime');

      const later = await call<ApiResponse<TestDrive>>('POST', '/crm/test-drives', {
        token: tokens.sales, body: { ...base, vehicleId: inStock.id, scheduledOn: FUTURE },
      });
      const early = await call('PATCH', `/crm/test-drives/${later.body.data.id}`, { token: tokens.sales, body: { status: 'completed' } });
      assert.equal(early.status, 400, 'cannot complete before its date');

      const done = await call<ApiResponse<TestDrive>>('PATCH', `/crm/test-drives/${created.body.data.id}`, {
        token: tokens.sales, body: { status: 'completed', feedback: 'Liked the space', rating: 4 },
      });
      assert.equal(done.status, 200);
      assert.equal(done.body.data.rating, 4);
      assert.equal((await call<ApiResponse<LeadView>>('GET', `/crm/leads/${lead.body.data.id}`, { token: tokens.sales })).body.data.status, 'interested');
      const reschedule = await call('PATCH', `/crm/test-drives/${created.body.data.id}`, { token: tokens.sales, body: { scheduledTime: '10:00' } });
      assert.equal(reschedule.status, 400, 'completed test drives cannot be rescheduled');

      const views = await call<ApiListResponse<TestDriveView>>('GET', `/crm/test-drives?leadId=${lead.body.data.id}`, { token: tokens.sales });
      assert.match(views.body.data[0].vehicleLabel, /^MPV SX/);
      assert.equal(views.body.data[0].contactName, 'Ravi Kumar');
    });

    it('customers: phone numbers are unique; customers with history cannot be deleted; search works', async () => {
      const dup = await call<ApiErrorResponse>('POST', '/crm/customers', {
        token: tokens.sales, body: { fullName: 'Someone Else', phone: '+91 98765 01001' },
      });
      assert.equal(dup.status, 409);
      assert.equal(dup.body.details?.[0]?.field, 'phone');
      assert.match(dup.body.message, /Anil Mehta/);

      const search = await call<ApiListResponse<Customer>>('GET', '/crm/customers?search=kothrud', { token: tokens.sales });
      assert.deepEqual(search.body.data.map((c) => c.fullName), ['Deepa Kulkarni']);

      const blocked = await call('DELETE', '/crm/customers/CUS-0005', { token: tokens.admin });
      assert.equal(blocked.status, 409);
    });

    it('customer profile data: bookings filter and sales executives', async () => {
      const bookings = await call<ApiListResponse<BookingView>>('GET', '/sales/bookings?customerId=CUS-0001', { token: tokens.sales });
      assert.ok(bookings.body.meta.total >= 1);
      assert.ok(bookings.body.data.every((b) => b.customerId === 'CUS-0001'));
      const executives = await call<ApiListResponse<SalesExecutive>>('GET', '/crm/sales-executives', { token: tokens.sales });
      assert.deepEqual(executives.body.data.filter((e) => e.assignable).map((e) => e.fullName), ['Priya Sharma', 'Vikram Joshi']);
      const kavita = executives.body.data.find((e) => e.id === 'EMP-0006');
      assert.deepEqual([kavita?.fullName, kavita?.assignable], ['Kavita Deshmukh', false], 'inactive staff keep their name on old records');
      const accounts = await call<ApiListResponse<SalesExecutive>>('GET', '/crm/sales-executives', { token: tokens.accounts });
      assert.equal(accounts.status, 200, 'Accounts sees names on Sales pages');
    });

    it('CRM changes show up in the dashboard and the CRM summary', async () => {
      const dashboard = async () =>
        (await call<ApiResponse<LeadsSummary>>('GET', '/dashboard/leads', { token: tokens.sales })).body.data.activeLeads;
      const summary = async () => (await call<ApiResponse<CrmSummary>>('GET', '/crm/summary', { token: tokens.sales })).body.data;
      const before = await dashboard();
      assert.equal((await summary()).activeLeads, before);

      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', { token: tokens.sales, body: leadBody({ phone: '9800000123' }) });
      assert.equal(await dashboard(), before + 1);
      const tasks = await call<ApiResponse<TasksSummary>>('GET', '/dashboard/tasks', { token: tokens.sales });
      assert.ok(tasks.body.data.tasks.some((t) => t.recordId === lead.body.data.id), 'a lead with nothing planned shows as a task');

      await call('PATCH', `/crm/leads/${lead.body.data.id}`, { token: tokens.sales, body: { status: 'lost' } });
      assert.equal(await dashboard(), before);
    });

    it('admin can delete an unconverted lead together with its activity', async () => {
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales, body: leadBody({ phone: '9800000321', nextFollowUpOn: FUTURE }),
      });
      assert.equal((await call('DELETE', `/crm/leads/${lead.body.data.id}`, { token: tokens.admin })).status, 204);
      const left = await call<ApiListResponse<FollowUpView>>('GET', `/crm/follow-ups?leadId=${lead.body.data.id}`, { token: tokens.admin });
      assert.equal(left.body.meta.total, 0);
    });
  });

  describe('Sales', () => {
    const today = todayInIndia();
    const inDays = (days: number) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const FUTURE = inDays(30);
    const price = { exShowroomPrice: 12_80_000, registrationCharges: 1_20_000, insuranceCharges: 45_000, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 10_000 };
    const quotationBody = (extra: Record<string, unknown> = {}) => ({
      customerId: 'CUS-0002', model: 'Sedan', variant: 'VX', colour: 'Pristine White', quotationDate: today, validUntil: inDays(15), ...price, ...extra,
    });
    const convertBody = (extra: Record<string, unknown> = {}) => ({ bookingAmount: 50_000, paymentMode: 'upi', expectedDeliveryDate: FUTURE, ...extra });
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    let quotationId = '';
    let first = '';
    let second = '';

    it('creates a quotation with a calculated total, and validates it', async () => {
      const res = await call<ApiResponse<QuotationView>>('POST', '/sales/quotations', { token: tokens.sales, body: quotationBody() });
      assert.equal(res.status, 201);
      quotationId = res.body.data.id;
      assert.match(quotationId, /^QTN-\d{4}$/);
      assert.equal(res.body.data.totalAmount, 14_35_000);
      assert.equal(res.body.data.status, 'draft');
      assert.equal(res.body.data.fuelType, 'petrol');

      const bad = async (extra: Record<string, unknown>) =>
        fieldOf(await call<ApiErrorResponse>('POST', '/sales/quotations', { token: tokens.sales, body: quotationBody(extra) }));
      assert.equal(await bad({ customerId: 'CUS-0999' }), 'customerId');
      assert.equal(await bad({ variant: 'Turbo' }), 'variant');
      assert.equal(await bad({ validUntil: inDays(120) }), 'validUntil');
      assert.equal(await bad({ discount: 20_00_000 }), 'discount');
      assert.equal(await bad({ status: 'accepted' }), 'status');
    });

    it('moves quotations through their statuses; expired ones cannot be accepted', async () => {
      const status = async (id: string, value: string) =>
        call<ApiResponse<QuotationView> & ApiErrorResponse>('POST', `/sales/quotations/${id}/status`, { token: tokens.sales, body: { status: value } });
      assert.equal((await status(quotationId, 'sent')).body.data.status, 'sent');
      assert.equal((await status(quotationId, 'accepted')).body.data.status, 'accepted');
      assert.equal((await status(quotationId, 'rejected')).status, 400, 'accepted is final');
      assert.equal((await call('PATCH', `/sales/quotations/${quotationId}`, { token: tokens.sales, body: { notes: 'x' } })).status, 400);

      const expired = await call<ApiListResponse<QuotationView>>('GET', '/sales/quotations?status=expired', { token: tokens.sales });
      assert.ok(expired.body.data.some((q) => q.id === 'QTN-0021'));
      const accept = await status('QTN-0021', 'accepted');
      assert.equal(accept.status, 400);
      assert.match(accept.body.details?.[0]?.message ?? '', /Valid until/);
    });

    it('converts an accepted quotation into a booking with its booking-amount payment', async () => {
      const res = await call<ApiResponse<BookingDetail>>('POST', '/sales/quotations/QTN-0024/convert', { token: tokens.sales, body: convertBody() });
      assert.equal(res.status, 201);
      const booking = res.body.data;
      first = booking.id;
      assert.equal(booking.reference, 'BK/26-27/0020');
      assert.equal(booking.status, 'confirmed');
      assert.equal(booking.quotationId, 'QTN-0024');
      assert.deepEqual(booking.payments.map((p) => [p.purpose, p.amount]), [['booking_amount', 50_000]]);
      assert.deepEqual([booking.payable, booking.received, booking.outstanding], [13_22_600, 50_000, 12_72_600]);

      const again = await call('POST', '/sales/quotations/QTN-0024/convert', { token: tokens.sales, body: convertBody() });
      assert.equal(again.status, 409);
      const quotation = await call<ApiResponse<QuotationView>>('GET', '/sales/quotations/QTN-0024', { token: tokens.sales });
      assert.equal(quotation.body.data.bookingId, first);
      assert.equal((await call('DELETE', '/sales/quotations/QTN-0024', { token: tokens.admin })).status, 409);
    });

    it('refuses a booking when no matching vehicle is free', async () => {
      // Hatchback ZX: one in transit, already promised to BKG-0018, and four in stock, removed here.
      const catalogue = await call<ApiListResponse<CatalogueItem>>('GET', '/sales/catalogue', { token: tokens.sales });
      const zx = catalogue.body.data.find((c) => c.model === 'Hatchback' && c.variant === 'ZX');
      assert.deepEqual([zx?.inTransit, zx?.waitingBookings, zx?.available], [1, 1, 4]);
      for (const id of ['VEH-0043', 'VEH-0044', 'VEH-0045', 'VEH-0061']) {
        assert.equal((await call('DELETE', `/inventory/vehicles/${id}`, { token: tokens.admin })).status, 204);
      }
      await call('POST', '/sales/quotations/QTN-0025/status', { token: tokens.sales, body: { status: 'accepted' } });
      const res = await call<ApiErrorResponse>('POST', '/sales/quotations/QTN-0025/convert', {
        token: tokens.sales, body: convertBody({ colour: 'Polar White' }),
      });
      assert.equal(res.status, 400);
      assert.match(res.body.details?.[0]?.message ?? '', /not already promised/);
    });

    it('allocates a matching vehicle; a vehicle cannot be on two active bookings', async () => {
      const options = await call<ApiListResponse<Vehicle>>('GET', `/sales/bookings/${first}/allocation-options`, { token: tokens.inventory });
      assert.deepEqual(options.body.data.map((v) => v.id), ['VEH-0018', 'VEH-0057']);

      const allocate = (id: string, vehicleId: string) =>
        call<ApiResponse<BookingDetail> & ApiErrorResponse>('POST', `/sales/bookings/${id}/allocate`, { token: tokens.inventory, body: { vehicleId } });
      const wrongColour = await allocate(first, 'VEH-0017');
      assert.equal(wrongColour.status, 400);
      assert.equal(fieldOf(wrongColour), 'vehicleId');

      const ok = await allocate(first, 'VEH-0018');
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.status, 'allocated');
      assert.equal(ok.body.data.vehicle?.status, 'allotted');

      const converted = await call<ApiResponse<BookingDetail>>('POST', `/sales/quotations/${quotationId}/convert`, { token: tokens.sales, body: convertBody() });
      assert.equal(converted.status, 201);
      second = converted.body.data.id;
      assert.equal(converted.body.data.reference, 'BK/26-27/0021');
      const taken = await allocate(second, 'VEH-0018');
      assert.equal(taken.status, 409);
      assert.match(taken.body.message, /already allocated to booking BK\/26-27\/0020/);
    });

    it('payments cannot exceed the balance until an administrator records an adjustment', async () => {
      const payment = { amount: 13_00_000, mode: 'bank_transfer', receivedOn: today, reference: 'NEFT-1' };
      const over = await call<ApiErrorResponse>('POST', `/sales/bookings/${first}/payments`, { token: tokens.accounts, body: payment });
      assert.equal(over.status, 400);
      assert.match(over.body.details?.[0]?.message ?? '', /outstanding balance of ₹12,72,600/);

      const adjustment = { amount: 27_400, reason: 'Extra accessories fitted' };
      assert.equal((await call('POST', `/sales/bookings/${first}/adjustments`, { token: tokens.sales, body: adjustment })).status, 403);
      const adjusted = await call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${first}/adjustments`, { token: tokens.admin, body: adjustment });
      assert.equal(adjusted.status, 201);
      assert.equal(adjusted.body.data.payable, 13_50_000);
      assert.equal(adjusted.body.data.adjustments?.[0]?.recordedBy, 'Rajesh Kulkarni');

      const paid = await call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${first}/payments`, { token: tokens.accounts, body: payment });
      assert.equal(paid.status, 201);
      assert.deepEqual([paid.body.data.received, paid.body.data.outstanding], [13_50_000, 0]);
      const payments = await call<ApiListResponse<PaymentView>>('GET', '/finance/payments', { token: tokens.accounts });
      assert.deepEqual(
        payments.body.data.filter((p) => p.bookingId === first).map((p) => p.id).sort(),
        paid.body.data.payments.map((p) => p.id).sort(),
        'sales payments are the finance payment records',
      );
    });

    it('cancelling releases the vehicle for another booking', async () => {
      const cancelled = await call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${first}/cancel`, {
        token: tokens.sales, body: { reason: 'Customer changed plans' },
      });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.body.data.status, 'cancelled');
      assert.equal(cancelled.body.data.vehicleId, undefined);
      const vehicle = await call<ApiResponse<Vehicle>>('GET', '/inventory/vehicles/VEH-0018', { token: tokens.inventory });
      assert.equal(vehicle.body.data.status, 'in_stock');

      const more = await call('POST', `/sales/bookings/${first}/payments`, { token: tokens.accounts, body: { amount: 1000, mode: 'cash', receivedOn: today } });
      assert.equal(more.status, 400, 'cancelled bookings take no payments');
      assert.equal((await call('DELETE', `/sales/bookings/${first}`, { token: tokens.admin })).status, 409, 'payments keep it on record');

      const reallocated = await call('POST', `/sales/bookings/${second}/allocate`, { token: tokens.inventory, body: { vehicleId: 'VEH-0018' } });
      assert.equal(reallocated.status, 200);
    });

    it('delivery waits for every readiness check, then completes the sale on the dashboard', async () => {
      const range = `from=${today}&to=${today}`;
      const salesToday = async () =>
        (await call<ApiResponse<SalesSummary>>('GET', `/dashboard/sales?${range}`, { token: tokens.admin })).body.data.salesCount;
      const before = await salesToday();

      const deliver = (body: Record<string, unknown> = { deliveredOn: today }) =>
        call<ApiResponse<BookingDetail> & ApiErrorResponse>('POST', '/sales/bookings/BKG-0014/deliver', { token: tokens.sales, body });
      const early = await deliver();
      assert.equal(early.status, 400);
      assert.match(early.body.details?.[0]?.message ?? '', /get the documents ready; fit the accessories/);

      const prepared = await call<ApiResponse<BookingDetail>>('PATCH', '/sales/bookings/BKG-0014/delivery', {
        token: tokens.sales, body: { documentsReady: true, accessoriesFitted: true },
      });
      assert.equal(prepared.body.data.readiness.ready, true);
      assert.equal((await deliver({ deliveredOn: inDays(1) })).status, 400, 'not in the future');

      const done = await deliver();
      assert.equal(done.status, 200);
      assert.equal(done.body.data.status, 'completed');
      assert.equal(done.body.data.handoverStatus, 'delivered');
      assert.equal(done.body.data.vehicle?.status, 'sold');
      assert.equal(await salesToday(), before + 1);

      const overview = await call<ApiResponse<SalesOverview>>('GET', '/sales/summary', { token: tokens.sales });
      assert.equal(overview.status, 200);
      assert.ok(overview.body.data.completedThisMonth >= 1);
      assert.equal((await call('POST', '/sales/bookings/BKG-0014/cancel', { token: tokens.sales, body: { reason: 'Too late now' } })).status, 400);
    });

    it('lists bookings with search and filters', async () => {
      const list = async (query: string) =>
        (await call<ApiListResponse<BookingView>>('GET', `/sales/bookings?${query}`, { token: tokens.sales })).body.data;
      assert.deepEqual((await list('search=BK/26-27/0013')).map((b) => b.id), ['BKG-0013']);
      assert.ok((await list('status=confirmed')).every((b) => b.status === 'confirmed'));
      assert.deepEqual((await list('handoverStatus=awaiting_vehicle')).map((b) => b.id).sort(), ['BKG-0016', 'BKG-0017', 'BKG-0018', 'BKG-0019']);
      const bad = await call<ApiErrorResponse>('GET', '/sales/bookings?status=pending', { token: tokens.sales });
      assert.equal(bad.status, 400);
    });
  });

  describe('Inventory', () => {
    const today = todayInIndia();
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    const vehicleBody = (extra: Record<string, unknown> = {}) => ({
      variantId: 'VAR-0005', vin: 'MA1HB21ZXRK900001', engineNumber: 'nvkphb21900001', colour: 'fiery red', purchasePrice: 734_700,
      manufacturerRef: 'NVK-DSP-TEST', expectedOn: today, ...extra,
    });
    let newVehicle = '';

    it('lists the catalogue with stock positions; Accounts has no access', async () => {
      const res = await call<ApiListResponse<VariantView>>('GET', '/inventory/variants', { token: tokens.sales });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 10);
      const gxAt = res.body.data.find((v) => v.model === 'Mid-size SUV' && v.variant === 'GX AT')!;
      assert.deepEqual([gxAt.available, gxAt.incoming, gxAt.exShowroomPrice], [3, 2, 18_20_000]);
      assert.equal((await call('GET', '/inventory/variants', { token: tokens.accounts })).status, 403);
      assert.equal((await call('POST', '/inventory/variants', { token: tokens.sales, body: {} })).status, 403);
    });

    it('adds catalogue variants with unique names; used variants keep their name and cannot be deleted', async () => {
      const body = {
        manufacturer: 'Navika Motors', model: 'Hatchback', variant: 'ZX AT', bodyType: 'hatchback', fuelType: 'petrol',
        transmission: 'automatic', colours: ['Polar White', ' Fiery Red '], exShowroomPrice: 8_60_000, seatingCapacity: 5,
      };
      const created = await call<ApiResponse<VariantView>>('POST', '/inventory/variants', { token: tokens.inventory, body });
      assert.equal(created.status, 201);
      assert.deepEqual([created.body.data.colours, created.body.data.active, created.body.data.available], [['Polar White', 'Fiery Red'], true, 0]);
      const duplicate = await call<ApiErrorResponse>('POST', '/inventory/variants', { token: tokens.inventory, body: { ...body, variant: 'zx at' } });
      assert.deepEqual([duplicate.status, fieldOf(duplicate)], [409, 'variant']);

      const catalogue = await call<ApiListResponse<CatalogueItem>>('GET', '/sales/catalogue', { token: tokens.sales });
      assert.ok(catalogue.body.data.some((c) => c.variantId === created.body.data.id), 'Sales sells from the Inventory catalogue');

      const rename = await call<ApiErrorResponse>('PATCH', '/inventory/variants/VAR-0009', { token: tokens.inventory, body: { variant: 'VX Plus' } });
      assert.equal(rename.status, 400);
      const removeColour = await call<ApiErrorResponse>('PATCH', '/inventory/variants/VAR-0009', {
        token: tokens.inventory, body: { colours: ['Pristine White', 'Midnight Black', 'Fiery Red'] },
      });
      assert.deepEqual([removeColour.status, fieldOf(removeColour)], [400, 'colours'], 'Silver Mist vehicles are in stock');
      const price = await call<ApiResponse<VariantView>>('PATCH', '/inventory/variants/VAR-0009', { token: tokens.inventory, body: { exShowroomPrice: 11_55_000 } });
      assert.equal(price.body.data.exShowroomPrice, 11_55_000);
      assert.equal((await call('DELETE', '/inventory/variants/VAR-0009', { token: tokens.admin })).status, 409);
      assert.equal((await call('DELETE', `/inventory/variants/${created.body.data.id}`, { token: tokens.inventory })).status, 403);
      assert.equal((await call('DELETE', `/inventory/variants/${created.body.data.id}`, { token: tokens.admin })).status, 204);
    });

    it('adds an incoming vehicle; VIN, engine number, colour and status are checked', async () => {
      const status = await call<ApiErrorResponse>('POST', '/inventory/vehicles', { token: tokens.inventory, body: vehicleBody({ status: 'in_stock' }) });
      assert.deepEqual([status.status, fieldOf(status)], [400, 'status'], 'status is never set directly');
      const colour = await call<ApiErrorResponse>('POST', '/inventory/vehicles', { token: tokens.inventory, body: vehicleBody({ colour: 'Lime Green' }) });
      assert.deepEqual([colour.status, fieldOf(colour)], [400, 'colour']);
      const engine = await call<ApiErrorResponse>('POST', '/inventory/vehicles', {
        token: tokens.inventory, body: vehicleBody({ engineNumber: 'NVKPHB21000101' }),
      });
      assert.deepEqual([engine.status, fieldOf(engine)], [409, 'engineNumber']);

      const created = await call<ApiResponse<VehicleDetail>>('POST', '/inventory/vehicles', { token: tokens.inventory, body: vehicleBody() });
      assert.equal(created.status, 201);
      newVehicle = created.body.data.id;
      assert.deepEqual(
        [created.body.data.status, created.body.data.stockState, created.body.data.model, created.body.data.variant, created.body.data.colour, created.body.data.engineNumber],
        ['in_transit', 'incoming', 'Hatchback', 'ZX', 'Fiery Red', 'NVKPHB21900001'],
      );
      const statusEdit = await call<ApiErrorResponse>('PATCH', `/inventory/vehicles/${newVehicle}`, { token: tokens.inventory, body: { status: 'sold' } });
      assert.deepEqual([statusEdit.status, fieldOf(statusEdit)], [400, 'status']);
      assert.equal((await call('POST', '/inventory/vehicles', { token: tokens.sales, body: vehicleBody() })).status, 403);
    });

    it('receiving and inspection: only received, inspected vehicles become available to Sales', async () => {
      const allocate = () =>
        call<ApiResponse<BookingDetail> & ApiErrorResponse>('POST', '/sales/bookings/BKG-0016/allocate', { token: tokens.inventory, body: { vehicleId: 'VEH-0026' } });
      const inTransit = await allocate();
      assert.equal(inTransit.status, 409);
      assert.match(inTransit.body.message, /still in transit/);
      const options = await call<ApiListResponse<Vehicle>>('GET', '/sales/bookings/BKG-0016/allocation-options', { token: tokens.inventory });
      assert.ok(!options.body.data.some((v) => v.id === 'VEH-0026'), 'not offered while in transit');

      const early = await call<ApiErrorResponse>('POST', '/inventory/vehicles/VEH-0026/inspect', {
        token: tokens.inventory, body: { result: 'passed', inspectedOn: today },
      });
      assert.equal(early.status, 400, 'arrival comes first');
      const received = await call<ApiResponse<VehicleDetail>>('POST', '/inventory/vehicles/VEH-0026/receive', { token: tokens.inventory, body: { receivedOn: today } });
      assert.deepEqual([received.status, received.body.data.stockState, received.body.data.expectedOn], [201, 'awaiting_inspection', undefined]);
      assert.equal((await call('POST', '/inventory/vehicles/VEH-0026/receive', { token: tokens.inventory, body: { receivedOn: today } })).status, 409);
      assert.match((await allocate()).body.message, /not yet through its arrival inspection/);

      const noNotes = await call<ApiErrorResponse>('POST', '/inventory/vehicles/VEH-0026/inspect', { token: tokens.inventory, body: { result: 'failed', inspectedOn: today } });
      assert.deepEqual([noNotes.status, fieldOf(noNotes)], [400, 'notes']);
      const failed = await call<ApiResponse<VehicleDetail>>('POST', '/inventory/vehicles/VEH-0026/inspect', {
        token: tokens.inventory, body: { result: 'failed', inspectedOn: today, notes: 'Charging port cover missing' },
      });
      assert.deepEqual([failed.body.data.stockState, failed.body.data.inspectedByName], ['inspection_failed', 'Amit Patil']);
      const passed = await call<ApiResponse<VehicleDetail>>('POST', '/inventory/vehicles/VEH-0026/inspect', {
        token: tokens.inventory, body: { result: 'passed', inspectedOn: today },
      });
      assert.deepEqual([passed.body.data.status, passed.body.data.stockState], ['in_stock', 'available']);

      const allocated = await allocate();
      assert.equal(allocated.status, 200);
      const reserved = await call<ApiResponse<VehicleDetail>>('GET', '/inventory/vehicles/VEH-0026', { token: tokens.sales });
      assert.deepEqual([reserved.body.data.stockState, reserved.body.data.booking?.reference, reserved.body.data.booking?.customerName !== undefined], ['reserved', 'BK/26-27/0016', true]);
      const colour = await call<ApiErrorResponse>('PATCH', '/inventory/vehicles/VEH-0026', { token: tokens.inventory, body: { colour: 'Ocean Blue' } });
      assert.deepEqual([colour.status, fieldOf(colour)], [400, 'colour']);
      assert.equal((await call('DELETE', '/inventory/vehicles/VEH-0026', { token: tokens.admin })).status, 409);
      const sold = await call<ApiErrorResponse>('PATCH', '/inventory/vehicles/VEH-0001', { token: tokens.inventory, body: { notes: 'x' } });
      assert.equal(sold.status, 409, 'delivered vehicles are kept as they are');
    });

    it('filters and searches vehicles, and summarises stock', async () => {
      const list = async (query: string) =>
        (await call<ApiListResponse<VehicleView>>('GET', `/inventory/vehicles?${query}`, { token: tokens.inventory })).body.data.map((v) => v.id);
      assert.deepEqual(await list('state=inspection_failed'), ['VEH-0030']);
      assert.deepEqual(await list('state=awaiting_inspection'), ['VEH-0029']);
      assert.deepEqual(await list('search=900001'), [newVehicle]);
      assert.deepEqual(await list('search=BK%2F26-27%2F0016'), ['VEH-0026']);
      assert.equal((await call('GET', '/inventory/vehicles?state=parked', { token: tokens.inventory })).status, 400);

      const summary = (await call<ApiResponse<InventorySummary>>('GET', '/inventory/summary', { token: tokens.inventory })).body.data;
      const counts = [summary.available, summary.reserved, summary.inTransit, summary.awaitingInspection, summary.inspectionFailed];
      assert.equal(summary.total, counts.reduce((a, b) => a + b, 0));
      assert.equal(summary.ageing.reduce((sum, b) => sum + b.count, 0), summary.total - summary.inTransit);
      assert.ok(summary.lowStock.every((v) => v.available <= summary.lowStockThreshold));
      assert.ok(summary.stockValue > 0);

      assert.equal((await call('DELETE', `/inventory/vehicles/${newVehicle}`, { token: tokens.admin })).status, 204, 'a record entered by mistake can go');
    });
  });

  describe('Procurement (Inventory)', () => {
    const today = todayInIndia();
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    const line = { variantId: 'VAR-0004', colour: 'ocean blue', quantity: 2, unitCost: 637_000 };
    let po = '';

    it('Sales can read orders and planning but not change them; Accounts cannot see them', async () => {
      const plan = await call<ApiListResponse<PurchasePlanRow>>('GET', '/inventory/purchase-planning', { token: tokens.sales });
      assert.equal(plan.status, 200);
      assert.equal(plan.body.data.length, 10);
      assert.ok(plan.body.data.every((r) => r.suggested === Math.max(r.waitingBookings + r.targetStock - r.available - r.incoming - r.onOrder, 0)));
      const orders = await call<ApiListResponse<PurchaseOrderView>>('GET', '/inventory/purchase-orders', { token: tokens.sales });
      assert.deepEqual(orders.body.data.map((o) => o.reference), ['PO/26-27/0003', 'PO/26-27/0002', 'PO/26-27/0001']);
      assert.equal((await call('POST', '/inventory/purchase-orders', { token: tokens.sales, body: { lines: [line] } })).status, 403);
      assert.equal((await call('GET', '/inventory/purchase-orders', { token: tokens.accounts })).status, 403);
    });

    it('creates a draft with a unique reference; lines are checked against the catalogue', async () => {
      const noLines = await call<ApiErrorResponse>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [] } });
      assert.deepEqual([noLines.status, fieldOf(noLines)], [400, 'lines']);
      const colour = await call<ApiErrorResponse>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [{ ...line, colour: 'Lime Green' }] } });
      assert.deepEqual([colour.status, fieldOf(colour)], [400, 'lines.0.colour']);
      const twice = await call<ApiErrorResponse>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [line, line] } });
      assert.deepEqual([twice.status, fieldOf(twice)], [400, 'lines.1.colour']);
      const quantity = await call<ApiErrorResponse>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [{ ...line, quantity: 0 }] } });
      assert.deepEqual([quantity.status, fieldOf(quantity)], [400, 'lines.0.quantity']);

      const created = await call<ApiResponse<PurchaseOrderDetail>>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [line] } });
      assert.equal(created.status, 201);
      po = created.body.data.id;
      const d = created.body.data;
      assert.deepEqual([d.reference, d.status, d.progress, d.manufacturer, d.lines[0].colour, d.ordered, d.orderValue], ['PO/26-27/0004', 'draft', 'draft', 'Navika Motors', 'Ocean Blue', 2, 1_274_000]);
      const edited = await call<ApiResponse<PurchaseOrderDetail>>('PATCH', `/inventory/purchase-orders/${po}`, { token: tokens.inventory, body: { notes: 'Low on LX' } });
      assert.equal(edited.body.data.notes, 'Low on LX');
    });

    it('places the order; only then can the manufacturer allocate vehicles, never more than ordered', async () => {
      const early = await call<ApiErrorResponse>('POST', `/inventory/purchase-orders/${po}/units`, { token: tokens.inventory, body: { lineId: 1, allocatedOn: today } });
      assert.equal(early.status, 409);
      const future = await call<ApiErrorResponse>('POST', `/inventory/purchase-orders/${po}/place`, { token: tokens.inventory, body: { orderDate: '2099-01-01' } });
      assert.deepEqual([future.status, fieldOf(future)], [400, 'orderDate']);
      const placed = await call<ApiResponse<PurchaseOrderDetail>>('POST', `/inventory/purchase-orders/${po}/place`, { token: tokens.inventory, body: { orderDate: today } });
      assert.deepEqual([placed.status, placed.body.data.status, placed.body.data.orderDate], [200, 'placed', today]);
      assert.equal((await call('PATCH', `/inventory/purchase-orders/${po}`, { token: tokens.inventory, body: { notes: 'x' } })).status, 409, 'a placed order is not edited');

      const allocate = (body: Record<string, unknown>) =>
        call<ApiResponse<PurchaseOrderDetail> & ApiErrorResponse>('POST', `/inventory/purchase-orders/${po}/units`, { token: tokens.inventory, body: { lineId: 1, allocatedOn: today, ...body } });
      const stockVin = await allocate({ vins: ['MA1HB21ZXRK000006'] });
      assert.deepEqual([stockVin.status, fieldOf(stockVin)], [409, 'vins'], 'VIN of a vehicle in stock');
      const orderVin = await allocate({ vins: ['MA1HB21ZXRK000012'] });
      assert.deepEqual([orderVin.status, fieldOf(orderVin)], [409, 'vins'], 'VIN allocated on another order');
      const tooMany = await allocate({ quantity: 3 });
      assert.deepEqual([tooMany.status, fieldOf(tooMany)], [400, 'quantity']);

      assert.equal((await allocate({ vins: ['ma1hb21lxrk900001'] })).status, 200);
      const second = await allocate({});
      assert.deepEqual([second.body.data.allocated, second.body.data.unallocated, second.body.data.unitViews.map((u) => u.vin ?? null)], [2, 0, ['MA1HB21LXRK900001', null]]);
      assert.equal((await allocate({})).status, 400, 'line fully allocated');
    });

    it('dispatch creates the Inventory vehicle in transit; receiving and inspection stay with Inventory', async () => {
      const dispatch = (unit: number, body: Record<string, unknown>) =>
        call<ApiResponse<PurchaseOrderDetail> & ApiErrorResponse>('POST', `/inventory/purchase-orders/${po}/units/${unit}/dispatch`, { token: tokens.inventory, body });
      const sameVin = await dispatch(2, { vin: 'MA1HB21LXRK900001', engineNumber: 'NVKPHB21900002', dispatchedOn: today });
      assert.deepEqual([sameVin.status, fieldOf(sameVin)], [409, 'vin']);
      const missing = await dispatch(1, { dispatchedOn: today });
      assert.equal(missing.status, 400, 'VIN and engine number are needed to dispatch');

      const sent = await dispatch(1, { vin: 'MA1HB21LXRK900001', engineNumber: 'nvkphb21900051', dispatchedOn: today, expectedOn: today, dispatchRef: 'NVK-DSP-TEST' });
      assert.equal(sent.status, 200);
      const unit = sent.body.data.unitViews[0];
      assert.deepEqual([unit.state, sent.body.data.dispatched, sent.body.data.inTransit], ['in_transit', 1, 1]);
      const vehicle = (await call<ApiResponse<VehicleDetail>>('GET', `/inventory/vehicles/${unit.vehicleId}`, { token: tokens.inventory })).body.data;
      assert.deepEqual(
        [vehicle.status, vehicle.colour, vehicle.purchasePrice, vehicle.manufacturerRef, vehicle.engineNumber, vehicle.purchaseOrder?.reference],
        ['in_transit', 'Ocean Blue', 637_000, 'NVK-DSP-TEST', 'NVKPHB21900051', 'PO/26-27/0004'],
      );
      assert.equal((await dispatch(1, { vin: 'MA1HB21LXRK900001', engineNumber: 'NVKPHB21900051', dispatchedOn: today })).status, 409, 'already dispatched');
      assert.equal((await call('POST', `/inventory/purchase-orders/${po}/cancel`, { token: tokens.inventory, body: { reason: 'Changed plan' } })).status, 409);

      const arrived = await call<ApiErrorResponse>('POST', `/inventory/vehicles/${unit.vehicleId}/receive`, { token: tokens.inventory, body: { receivedOn: today } });
      assert.equal(arrived.status, 201, arrived.body.message);
      const after = (await call<ApiResponse<PurchaseOrderDetail>>('GET', `/inventory/purchase-orders/${po}`, { token: tokens.sales })).body.data;
      assert.deepEqual([after.received, after.inTransit, after.progress, after.unitViews[0].state], [1, 0, 'partly_received', 'awaiting_inspection'], 'not available until inspected');

      assert.equal((await call('DELETE', `/inventory/vehicles/${unit.vehicleId}`, { token: tokens.admin })).status, 409, 'kept: it came from an order');
      assert.equal((await call('DELETE', `/inventory/purchase-orders/${po}`, { token: tokens.admin })).status, 409, 'only drafts are deleted');
    });

    it('drafts can be cancelled or deleted (deleting is for Administrators)', async () => {
      assert.equal((await call('DELETE', '/inventory/purchase-orders/PO-0003', { token: tokens.inventory })).status, 403);
      const cancelled = await call<ApiResponse<PurchaseOrderDetail>>('POST', '/inventory/purchase-orders/PO-0003/cancel', { token: tokens.inventory, body: { reason: 'Not needed' } });
      assert.deepEqual([cancelled.body.data.status, cancelled.body.data.progress], ['cancelled', 'cancelled']);
      const draft = await call<ApiResponse<PurchaseOrderDetail>>('POST', '/inventory/purchase-orders', { token: tokens.inventory, body: { lines: [line] } });
      assert.equal((await call('DELETE', `/inventory/purchase-orders/${draft.body.data.id}`, { token: tokens.admin })).status, 204);
    });
  });

  describe('Finance', () => {
    const today = todayInIndia();
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    let invoiceId = '';

    it('lists invoices with payment status worked out from the booking payments', async () => {
      const list = async (query = '') =>
        (await call<ApiListResponse<InvoiceView>>('GET', `/finance/invoices${query}`, { token: tokens.accounts })).body.data;
      const all = await list();
      assert.equal(all.length, 14);
      const partly = await list('?paymentStatus=partially_paid');
      assert.deepEqual(partly.map((i) => i.invoiceNumber), ['INV/26-27/0013']);
      assert.deepEqual([partly[0].received, partly[0].outstanding], [4_51_000, 8_61_600]);
      assert.deepEqual((await list('?status=cancelled')).map((i) => i.id), ['INV-0006']);
      assert.deepEqual((await list('?search=Hatchback&from=2026-11-01&to=2026-11-30')).map((i) => i.id), ['INV-0011', 'INV-0010']);

      const detail = await call<ApiResponse<InvoiceDetail>>('GET', '/finance/invoices/INV-0009', { token: tokens.accounts });
      assert.equal(detail.body.data.gstRate, 5, 'the electric Compact SUV has its own row');
      assert.equal(detail.body.data.taxableAmount + detail.body.data.gstAmount + detail.body.data.cessAmount, detail.body.data.saleValue);
      assert.equal(detail.body.data.paymentStatus, 'paid');
      assert.ok(detail.body.data.payments.every((p) => p.invoiceId === 'INV-0009'));
    });

    it('invoices only allocated or delivered bookings, once, at the booking price and model rate', async () => {
      const invoiceable = await call<ApiListResponse<InvoiceableBooking>>('GET', '/finance/invoiceable-bookings', { token: tokens.accounts });
      assert.ok(invoiceable.body.data.some((b) => b.bookingId === 'BKG-0015'));
      assert.ok(!invoiceable.body.data.some((b) => b.bookingId === 'BKG-0013'), 'already invoiced');

      const create = (bookingId: string, extra: Record<string, unknown> = {}) =>
        call<ApiResponse<InvoiceDetail> & ApiErrorResponse>('POST', '/finance/invoices', { token: tokens.accounts, body: { bookingId, ...extra } });
      assert.equal(fieldOf(await create('BKG-0006')), 'bookingId', 'cancelled booking');
      assert.equal(fieldOf(await create('BKG-0019')), 'bookingId', 'no vehicle yet');
      assert.equal(fieldOf(await create('BKG-0015', { invoiceDate: '2026-11-01' })), 'invoiceDate', 'before the booking');
      assert.equal((await create('BKG-0015')).status, 201);
      const created = (await create('BKG-0015', {})).body;
      assert.equal(fieldOf({ body: created }), 'bookingId', 'one active invoice per booking');

      const list = await call<ApiListResponse<InvoiceView>>('GET', '/finance/invoices?search=BK/26-27/0015', { token: tokens.accounts });
      const invoice = list.body.data[0];
      invoiceId = invoice.id;
      assert.equal(invoice.invoiceNumber, 'INV/26-27/0015');
      assert.equal(invoice.invoiceDate, today);
      // MPV at 40%: sale ₹11,80,000 → taxable ₹8,42,857 + GST ₹3,37,143; total is the booking's ₹13,52,600.
      assert.deepEqual([invoice.saleValue, invoice.taxableAmount, invoice.gstAmount, invoice.totalAmount], [11_80_000, 8_42_857, 3_37_143, 13_52_600]);
      assert.deepEqual([invoice.received, invoice.paymentStatus], [31_000, 'partially_paid'], 'the booking amount counts');

      const booking = await call<ApiResponse<BookingDetail>>('GET', '/sales/bookings/BKG-0015', { token: tokens.sales });
      assert.equal(booking.body.data.invoice?.invoiceNumber, 'INV/26-27/0015');
      const adjust = await call('POST', '/sales/bookings/BKG-0015/adjustments', { token: tokens.admin, body: { amount: 5000, reason: 'Mats' } });
      assert.equal(adjust.status, 409, 'the invoiced price is fixed');
      const cancel = await call('POST', '/sales/bookings/BKG-0015/cancel', { token: tokens.sales, body: { reason: 'Changed mind' } });
      assert.equal(cancel.status, 409, 'cancel the invoice first');
    });

    it('records payments against an invoice up to its outstanding balance', async () => {
      const pay = (amount: number, extra: Record<string, unknown> = {}) =>
        call<ApiResponse<Payment> & ApiErrorResponse>('POST', '/finance/payments', {
          token: tokens.accounts, body: { invoiceId, amount, mode: 'loan', receivedOn: today, reference: 'HDFC-DISB-1', ...extra },
        });
      const over = await pay(13_21_601);
      assert.equal(over.status, 400);
      assert.match(over.body.details?.[0]?.message ?? '', /outstanding balance of ₹13,21,600/);
      assert.equal(fieldOf(await pay(1000, { invoiceId: 'INV-0006' })), 'invoiceId', 'cancelled invoices take no payments');
      assert.equal(fieldOf(await pay(1000, { receivedOn: '2030-01-01' })), 'receivedOn');
      assert.equal((await call('POST', '/finance/payments', { token: tokens.sales, body: {} })).status, 403);

      const paid = await pay(13_21_600);
      assert.equal(paid.status, 201);
      assert.deepEqual([paid.body.data.invoiceId, paid.body.data.bookingId, paid.body.data.purpose], [invoiceId, 'BKG-0015', 'payment']);
      const invoice = (await call<ApiResponse<InvoiceDetail>>('GET', `/finance/invoices/${invoiceId}`, { token: tokens.accounts })).body.data;
      assert.deepEqual([invoice.paymentStatus, invoice.outstanding, invoice.payments.length], ['paid', 0, 2]);
      assert.equal((await pay(1)).status, 400, 'fully paid');

      const history = await call<ApiListResponse<PaymentView>>('GET', `/finance/payments?invoiceId=${invoiceId}`, { token: tokens.accounts });
      assert.deepEqual(history.body.data.map((p) => p.invoiceNumber), ['INV/26-27/0015', 'INV/26-27/0015']);
      const booking = await call<ApiResponse<BookingDetail>>('GET', '/sales/bookings/BKG-0015', { token: tokens.sales });
      assert.equal(booking.body.data.outstanding, 0, 'Sales sees the same payment');
    });

    it('cancels an undelivered invoice, keeps its number, and lets the booking be invoiced again', async () => {
      const delivered = await call<ApiErrorResponse>('POST', '/finance/invoices/INV-0001/cancel', { token: tokens.accounts, body: { reason: 'Wrong price' } });
      assert.equal(delivered.status, 409);
      const cancelled = await call<ApiResponse<InvoiceDetail>>('POST', `/finance/invoices/${invoiceId}/cancel`, { token: tokens.accounts, body: { reason: 'Raised in error' } });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.body.data.status, 'cancelled');
      assert.equal((await call('POST', `/finance/invoices/${invoiceId}/cancel`, { token: tokens.accounts, body: { reason: 'Again' } })).status, 409);

      const again = await call<ApiResponse<InvoiceDetail>>('POST', '/finance/invoices', { token: tokens.accounts, body: { bookingId: 'BKG-0015' } });
      assert.equal(again.status, 201);
      assert.equal(again.body.data.invoiceNumber, 'INV/26-27/0016');
      assert.deepEqual([again.body.data.paymentStatus, again.body.data.payments.length], ['paid', 2], 'payments move to the new invoice');
    });

    it('summarises invoiced, collected, receivables and expenses for a range', async () => {
      const res = await call<ApiResponse<FinanceSummary>>('GET', '/finance/summary?from=2026-11-01&to=2026-11-30', { token: tokens.accounts });
      assert.equal(res.status, 200);
      const s = res.body.data;
      assert.equal(s.invoiced.count, 4);
      assert.equal(s.invoiced.totalAmount, 7_85_900 + 18_38_700 + 7_70_900 + 21_21_400);
      assert.equal(s.receivables.amount, 8_61_600, 'only INV/26-27/0013 is not fully paid');
      assert.deepEqual([s.receivables.unpaid, s.receivables.partiallyPaid], [0, 1]);
      const { upTo15Days, from16To30Days, over30Days } = s.receivables.ageing;
      assert.equal(upTo15Days + from16To30Days + over30Days, s.receivables.amount, 'the ageing buckets add up to the outstanding amount');
      assert.deepEqual(s.payables, { count: 2, amount: 18_500 + 64_200 }, 'the unpaid and the undated expense are due payments');
      assert.deepEqual([s.expenses.count, s.expenses.amount], [5, 13_89_300]);
      assert.equal(s.expenses.byCategory[0].category, 'salaries');
      assert.equal((await call('GET', '/finance/summary?from=2026-12-10&to=2026-12-01', { token: tokens.accounts })).status, 400);

      const dashboard = await call<ApiResponse<SalesSummary>>('GET', '/dashboard/sales?from=2026-11-01&to=2026-11-30', { token: tokens.accounts });
      assert.equal(dashboard.body.data.receivables, 8_61_600, 'the dashboard shows the same receivables');
      assert.ok(dashboard.body.data.collected > 0);
    });

    it('manages expenses; only administrators delete them', async () => {
      const created = await call<ApiResponse<Expense> & ApiErrorResponse>('POST', '/finance/expenses', {
        token: tokens.accounts, body: { category: 'office', description: 'Tea and coffee', amount: 2400, expenseDate: today, mode: 'cash' },
      });
      assert.equal(created.status, 201);
      const id = created.body.data.id;
      assert.equal(id, 'EXP-0017');
      const future = await call<ApiErrorResponse>('POST', '/finance/expenses', {
        token: tokens.accounts, body: { category: 'office', description: 'Later', amount: 1, expenseDate: '2030-01-01' },
      });
      assert.equal(fieldOf(future), 'expenseDate');
      const updated = await call<ApiResponse<Expense>>('PATCH', `/finance/expenses/${id}`, { token: tokens.accounts, body: { amount: 2600, mode: null } });
      assert.deepEqual([updated.body.data.amount, updated.body.data.mode], [2600, undefined]);
      const office = await call<ApiListResponse<Expense>>('GET', '/finance/expenses?category=office', { token: tokens.accounts });
      assert.deepEqual(office.body.data.map((e) => e.id), [id, 'EXP-0010']);
      assert.equal((await call('DELETE', `/finance/expenses/${id}`, { token: tokens.accounts })).status, 403);
      assert.equal((await call('DELETE', `/finance/expenses/${id}`, { token: tokens.admin })).status, 204);
    });

    it('keeps one GST rate per model and fuel type; administrators change them', async () => {
      const rates = await call<ApiListResponse<GstRate>>('GET', '/finance/gst-rates', { token: tokens.accounts });
      assert.equal(rates.body.data.length, 6);
      const duplicate = await call<ApiErrorResponse>('POST', '/finance/gst-rates', { token: tokens.admin, body: { model: 'sedan', gstRate: 28, cessRate: 0 } });
      assert.equal(duplicate.status, 409);
      assert.equal(fieldOf(duplicate), 'model');
      const hybrid = await call<ApiResponse<GstRate>>('POST', '/finance/gst-rates', {
        token: tokens.admin, body: { model: 'Sedan', fuelType: 'hybrid', gstRate: 28, cessRate: 15, notes: 'Illustrative' },
      });
      assert.equal(hybrid.status, 201);
      const changed = await call<ApiResponse<GstRate>>('PATCH', `/finance/gst-rates/${hybrid.body.data.id}`, { token: tokens.admin, body: { cessRate: 0 } });
      assert.equal(changed.body.data.cessRate, 0);
      assert.equal((await call('PATCH', `/finance/gst-rates/${hybrid.body.data.id}`, { token: tokens.accounts, body: { cessRate: 1 } })).status, 403);
      assert.equal((await call('DELETE', `/finance/gst-rates/${hybrid.body.data.id}`, { token: tokens.admin })).status, 204);
      const issued = await call<ApiResponse<InvoiceDetail>>('GET', '/finance/invoices/INV-0008', { token: tokens.accounts });
      assert.equal(issued.body.data.gstRate, 40, 'issued invoices keep their rate');
    });
  });

  describe('user administration', () => {
    it('creates a user who can then sign in; the hash is never returned', async () => {
      const res = await call<ApiResponse<User>>('POST', '/admin/users', {
        token: tokens.admin,
        body: { name: 'New Person', email: 'new.person@demomotors.in', role: 'accounts_executive', password: 'Password1' },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.active, true);
      assert.ok(!('passwordHash' in res.body.data));
      await login('new.person@demomotors.in', 'Password1');

      const duplicate = await call('POST', '/admin/users', {
        token: tokens.admin,
        body: { name: 'Again', email: 'NEW.PERSON@demomotors.in', role: 'admin', password: 'Password1' },
      });
      assert.equal(duplicate.status, 409);
    });

    it('a deactivated user loses access immediately', async () => {
      const token = await login('new.person@demomotors.in', 'Password1');
      const users = await call<ApiListResponse<User>>('GET', '/admin/users', { token: tokens.admin });
      const user = users.body.data.find((u) => u.email === 'new.person@demomotors.in');
      assert.ok(user);
      await call('PATCH', `/admin/users/${user.id}`, { token: tokens.admin, body: { active: false } });
      assert.equal((await call('GET', '/auth/me', { token })).status, 401);
    });

    it('admins cannot deactivate or delete themselves', async () => {
      const deactivate = await call<ApiErrorResponse>('PATCH', '/admin/users/USR-0001', { token: tokens.admin, body: { active: false } });
      assert.equal(deactivate.status, 400);
      const remove = await call<ApiErrorResponse>('DELETE', '/admin/users/USR-0001', { token: tokens.admin });
      assert.equal(remove.status, 400);
    });
  });

  describe('Employees', () => {
    const today = todayInIndia();
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    const newEmployee = { fullName: 'Neha Kulkarni', designation: 'Sales Consultant', departmentId: 'DEP-0002', phone: '9822011009', email: 'neha.kulkarni@demomotors.in', joinedOn: '2026-12-01' };
    let id = '';
    let token = '';

    it('lists employees with department, account and filters', async () => {
      const list = async (query = '') => (await call<ApiListResponse<EmployeeView>>('GET', `/employees${query}`, { token: tokens.admin })).body.data;
      assert.equal((await list('?status=active')).length, 7);
      assert.deepEqual((await list('?status=inactive')).map((e) => e.id), ['EMP-0006']);
      const sales = await list('?departmentId=DEP-0002');
      assert.deepEqual(sales.map((e) => e.id), ['EMP-0002', 'EMP-0005']);
      assert.deepEqual([sales[0].departmentName, sales[0].account?.role, sales[0].account?.active], ['Sales', 'sales_executive', true]);
      assert.deepEqual((await list('?search=yard')).map((e) => e.id), ['EMP-0008']);
      const detail = await call<ApiResponse<EmployeeDetail>>('GET', '/employees/EMP-0002', { token: tokens.admin });
      assert.ok(detail.body.data.recentAttendance.length > 0);
      assert.equal((await call('GET', '/employees/EMP-0999', { token: tokens.admin })).status, 404);
    });

    it('adds an employee with a unique ID, email and phone in an existing department', async () => {
      const create = (extra: Record<string, unknown> = {}) =>
        call<ApiResponse<EmployeeDetail> & ApiErrorResponse>('POST', '/employees', { token: tokens.admin, body: { ...newEmployee, ...extra } });
      assert.equal(fieldOf(await create({ departmentId: 'DEP-0099' })), 'departmentId');
      assert.equal(fieldOf(await create({ joinedOn: '2030-01-01' })), 'joinedOn');
      const clash = await create({ email: 'PRIYA.SHARMA@demomotors.in' });
      assert.deepEqual([clash.status, fieldOf(clash)], [409, 'email']);
      assert.equal(fieldOf(await create({ phone: '9822011002' })), 'phone');
      assert.equal((await call('POST', '/employees', { token: tokens.sales, body: newEmployee })).status, 403);

      const created = await create();
      assert.equal(created.status, 201);
      id = created.body.data.id;
      assert.equal(id, 'EMP-0009');
      assert.deepEqual([created.body.data.status, created.body.data.departmentName, created.body.data.account], ['active', 'Sales', undefined]);
      const executives = await call<ApiListResponse<SalesExecutive>>('GET', '/crm/sales-executives', { token: tokens.sales });
      assert.ok(executives.body.data.some((e) => e.id === id && e.assignable), 'active Sales employees are sales executives');
    });

    it('gives application access to active employees only, one account each', async () => {
      const account = (employeeId: string, email: string) =>
        call<ApiResponse<User> & ApiErrorResponse>('POST', '/admin/users', {
          token: tokens.admin, body: { name: 'Staff', email, role: 'sales_executive', password: 'Password1', employeeId },
        });
      const inactive = await account('EMP-0006', 'kavita@demomotors.in');
      assert.deepEqual([inactive.status, fieldOf(inactive)], [400, 'employeeId']);
      assert.equal((await account(id, 'neha.kulkarni@demomotors.in')).status, 201);
      const second = await account(id, 'neha.k@demomotors.in');
      assert.deepEqual([second.status, fieldOf(second)], [409, 'employeeId']);
      token = await login('neha.kulkarni@demomotors.in', 'Password1');
      const detail = await call<ApiResponse<EmployeeDetail>>('GET', `/employees/${id}`, { token: tokens.admin });
      assert.deepEqual([detail.body.data.account?.roleName, detail.body.data.account?.active], ['Sales Executive', true]);
    });

    it('records attendance once per employee and day, for active employees, not in the future', async () => {
      const mark = (body: Record<string, unknown>) =>
        call<ApiResponse<AttendanceView> & ApiErrorResponse>('POST', '/employees/attendance', { token: tokens.admin, body });
      assert.equal((await mark({ employeeId: id, date: today, status: 'present' })).status, 201);
      const again = await mark({ employeeId: id, date: today, status: 'absent' });
      assert.deepEqual([again.status, fieldOf(again)], [409, 'date']);
      assert.equal(fieldOf(await mark({ employeeId: 'EMP-0006', date: today, status: 'present' })), 'employeeId');
      assert.equal(fieldOf(await mark({ employeeId: id, date: '2026-11-30', status: 'present' })), 'date', 'before joining');
      assert.equal(fieldOf(await mark({ employeeId: id, date: '2030-01-01', status: 'present' })), 'date');

      const register = await call<ApiListResponse<AttendanceView>>('POST', '/employees/attendance/register', {
        token: tokens.admin,
        body: { date: today, entries: [{ employeeId: id, status: 'leave', notes: 'Medical' }, { employeeId: 'EMP-0002', status: 'present' }] },
      });
      assert.equal(register.status, 200);
      const mine = register.body.data.filter((a) => a.employeeId === id);
      assert.deepEqual(mine.map((a) => [a.status, a.notes]), [['leave', 'Medical']], 'the register updates instead of duplicating');
      const bad = await call<ApiErrorResponse>('POST', '/employees/attendance/register', {
        token: tokens.admin, body: { date: today, entries: [{ employeeId: id, status: 'late' }] },
      });
      assert.equal(fieldOf(bad), 'entries.0.status');

      const list = await call<ApiListResponse<AttendanceView>>('GET', `/employees/attendance?employeeId=EMP-0005&status=leave`, { token: tokens.admin });
      assert.deepEqual(list.body.data.map((a) => a.date), ['2026-12-04', '2026-12-03']);
      const summary = await call<ApiResponse<AttendanceSummary>>('GET', '/employees/attendance/summary?from=2026-12-01&to=2026-12-07', { token: tokens.admin });
      assert.deepEqual(summary.body.data.totals, { present: 37, absent: 2, leave: 3 });
      const team = await call<ApiResponse<TeamSummary>>('GET', '/dashboard/team', { token: tokens.admin });
      assert.equal(team.body.data.activeEmployees, 8);
    });

    it('an inactive employee loses access at once and gets no new work', async () => {
      assert.equal(fieldOf(await call<ApiErrorResponse>('POST', '/employees/EMP-0001/status', { token: tokens.admin, body: { status: 'inactive' } })), 'status', 'not yourself');
      const off = await call<ApiResponse<EmployeeDetail>>('POST', `/employees/${id}/status`, { token: tokens.admin, body: { status: 'inactive' } });
      assert.equal(off.status, 200);
      assert.deepEqual([off.body.data.status, off.body.data.inactiveFrom, off.body.data.account?.active], ['inactive', today, false]);
      assert.equal((await call('GET', '/auth/me', { token })).status, 401);
      assert.equal((await call('POST', '/auth/login', { body: { email: 'neha.kulkarni@demomotors.in', password: 'Password1' } })).status, 401);

      const lead = await call<ApiErrorResponse>('PATCH', '/crm/leads/LEAD-0002', { token: tokens.sales, body: { assignedToId: id } });
      assert.deepEqual([lead.status, fieldOf(lead)], [400, 'assignedToId']);
      assert.match(lead.body.message, /inactive and cannot be given new work/);
      const executives = await call<ApiListResponse<SalesExecutive>>('GET', '/crm/sales-executives', { token: tokens.sales });
      assert.ok(!executives.body.data.some((e) => e.id === id && e.assignable));
      const enable = await call<ApiErrorResponse>('PATCH', `/admin/users/${off.body.data.account?.userId}`, { token: tokens.admin, body: { active: true } });
      assert.deepEqual([enable.status, fieldOf(enable)], [400, 'active'], 'no access while the employee is inactive');

      const back = await call<ApiResponse<EmployeeDetail>>('POST', `/employees/${id}/status`, { token: tokens.admin, body: { status: 'active' } });
      assert.deepEqual([back.body.data.status, back.body.data.inactiveFrom, back.body.data.account?.active], ['active', undefined, false]);
      assert.equal((await call('PATCH', `/admin/users/${back.body.data.account?.userId}`, { token: tokens.admin, body: { active: true } })).status, 200);
      await login('neha.kulkarni@demomotors.in', 'Password1');
    });

    it('manages departments; occupied and Sales departments cannot be deleted', async () => {
      const created = await call<ApiResponse<DepartmentView>>('POST', '/employees/departments', { token: tokens.admin, body: { name: 'Workshop' } });
      assert.equal(created.status, 201);
      const duplicate = await call<ApiErrorResponse>('POST', '/employees/departments', { token: tokens.admin, body: { name: ' sales ' } });
      assert.deepEqual([duplicate.status, fieldOf(duplicate)], [409, 'name']);
      const list = await call<ApiListResponse<DepartmentView>>('GET', '/employees/departments', { token: tokens.admin });
      const sales = list.body.data.find((d) => d.name === 'Sales');
      assert.deepEqual([sales?.activeEmployees, list.body.data.find((d) => d.name === 'Service')?.inactiveEmployees], [3, 1]);
      assert.equal((await call('DELETE', '/employees/departments/DEP-0005', { token: tokens.admin })).status, 409, 'Service still has Kavita');
      assert.equal((await call('DELETE', '/employees/departments/DEP-0002', { token: tokens.admin })).status, 409);
      const moved = await call<ApiResponse<EmployeeDetail>>('PATCH', `/employees/${id}`, { token: tokens.admin, body: { departmentId: created.body.data.id } });
      assert.equal(moved.body.data.departmentName, 'Workshop', 'one department at a time');
      assert.equal((await call('PATCH', `/employees/${id}`, { token: tokens.admin, body: { departmentId: 'DEP-0002' } })).status, 200);
      assert.equal((await call('DELETE', `/employees/departments/${created.body.data.id}`, { token: tokens.admin })).status, 204);
    });

    it('employees with records are kept; only a mistaken entry is deleted', async () => {
      const used = await call<ApiErrorResponse>('DELETE', '/employees/EMP-0002', { token: tokens.admin });
      assert.equal(used.status, 409);
      assert.match(used.body.message, /Make them inactive instead/);
      const mistake = await call<ApiResponse<EmployeeDetail>>('POST', '/employees', {
        token: tokens.admin, body: { ...newEmployee, fullName: 'Typo Entry', phone: '9822011099', email: 'typo@demomotors.in' },
      });
      assert.equal((await call('DELETE', `/employees/${mistake.body.data.id}`, { token: tokens.sales })).status, 403);
      assert.equal((await call('DELETE', `/employees/${mistake.body.data.id}`, { token: tokens.admin })).status, 204);
    });
  });

  describe('Registrations (RTO)', () => {
    const today = todayInIndia();
    const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;
    let reg = '';
    const docs = ['form_20', 'form_21', 'form_22', 'invoice', 'insurance', 'identity_proof', 'address_proof', 'pan_or_form_60'];

    it('Sales, Inventory and Accounts can read; only Sales and Admin change; VAHAN is not connected', async () => {
      const rows = await call<ApiListResponse<RegistrationView>>('GET', '/registrations', { token: tokens.accounts });
      assert.equal(rows.status, 200);
      assert.deepEqual(
        // Bookings invoiced by the tests above have started registrations too.
        rows.body.data.filter((r) => r.id <= 'REG-0005').map((r) => [r.id, r.stage]),
        [['REG-0005', 'preparing'], ['REG-0004', 'submitted'], ['REG-0003', 'pending'], ['REG-0002', 'rc_generated'], ['REG-0001', 'rc_received']],
      );
      assert.equal(rows.body.data.find((r) => r.id === 'REG-0003')?.openObjections, 1);
      const byBooking = await call<ApiListResponse<RegistrationView>>('GET', '/registrations?bookingId=BKG-0013', { token: tokens.inventory });
      assert.deepEqual(byBooking.body.data.map((r) => r.id), ['REG-0005']);
      assert.equal((await call('POST', '/registrations', { token: tokens.inventory, body: { bookingId: 'BKG-0014', rtoOffice: 'MH-12 Pune' } })).status, 403);
      assert.equal((await call('POST', '/registrations', { token: tokens.accounts, body: { bookingId: 'BKG-0014', rtoOffice: 'MH-12 Pune' } })).status, 403);
      const integration = await call<ApiResponse<RegistrationIntegrationStatus>>('GET', '/registrations/integration', { token: tokens.sales });
      assert.equal(integration.body.data.vahan.connected, false);
    });

    it('starts from an allocated or delivered booking; customer and vehicle come from their records', async () => {
      const candidates = await call<ApiListResponse<RegistrationCandidate>>('GET', '/registrations/candidates', { token: tokens.sales });
      const ids = candidates.body.data.map((c) => c.bookingId);
      assert.ok(ids.includes('BKG-0014'));
      assert.ok(!ids.includes('BKG-0015'), 'started by itself when it was invoiced');
      assert.ok(!ids.includes('BKG-0013'), 'already has a registration');
      assert.ok(!ids.includes('BKG-0019'), 'no vehicle yet');
      const confirmed = await call<ApiErrorResponse>('POST', '/registrations', { token: tokens.sales, body: { bookingId: 'BKG-0019', rtoOffice: 'MH-12 Pune' } });
      assert.deepEqual([confirmed.status, fieldOf(confirmed)], [400, 'bookingId']);
      const twice = await call<ApiErrorResponse>('POST', '/registrations', { token: tokens.sales, body: { bookingId: 'BKG-0013', rtoOffice: 'MH-12 Pune' } });
      assert.deepEqual([twice.status, fieldOf(twice)], [409, 'bookingId']);

      // A paper collected on the booking goes to the checklist; from then on it is ticked there.
      const paper = (key: string, done: boolean, token = tokens.sales) => call<ApiResponse<BookingDetail>>('PATCH', `/sales/bookings/BKG-0014/documents/${key}`, { token, body: { done } });
      assert.equal((await paper('identity_proof', true, tokens.accounts)).status, 403);
      assert.equal((await paper('form_20', true)).status, 404, "only the customer's papers");
      assert.deepEqual((await paper('identity_proof', true)).body.data.customerDocuments, [{ key: 'identity_proof', doneOn: today }]);

      const created = await call<ApiResponse<RegistrationDetail>>('POST', '/registrations', { token: tokens.sales, body: { bookingId: 'BKG-0014', rtoOffice: 'MH-12 Pune' } });
      assert.equal(created.status, 201);
      const d = created.body.data;
      reg = d.id;
      assert.deepEqual(
        [d.stage, d.customer.fullName, d.vehicle.id, d.vehicle.vin.length, d.feeAmount, d.feeStatus, d.checklistDone, d.checklistTotal, d.history[0].by],
        ['preparing', 'Shalini Gupta', 'VEH-0014', 17, 141_900, 'unpaid', 1, 8, 'Priya Sharma'],
      );
      assert.deepEqual([d.daysWaiting, d.stuck], [0, false]);
      assert.equal((await paper('address_proof', true)).status, 409, 'the registration has started');
    });

    it('submits only with the checklist complete, the policy recorded and a unique application number', async () => {
      const submit = (applicationNumber: string) =>
        call<ApiResponse<RegistrationDetail> & ApiErrorResponse>('POST', `/registrations/${reg}/submit`, { token: tokens.sales, body: { applicationNumber, submittedOn: today } });
      assert.equal((await submit('APP0001')).status, 409);
      for (const key of docs) {
        assert.equal((await call('PATCH', `/registrations/${reg}/checklist/${key}`, { token: tokens.sales, body: { done: true } })).status, 200);
      }
      assert.equal((await call('PATCH', `/registrations/${reg}/checklist/nonsense`, { token: tokens.sales, body: { done: true } })).status, 404);
      assert.equal((await submit('APP0001')).status, 409, 'no insurance policy yet');
      const dates = await call<ApiErrorResponse>('PATCH', `/registrations/${reg}`, { token: tokens.sales, body: { policyValidFrom: today, policyValidTo: '2020-01-01' } });
      assert.deepEqual([dates.status, fieldOf(dates)], [400, 'policyValidTo']);
      const insured = await call<ApiResponse<RegistrationDetail>>('PATCH', `/registrations/${reg}`, {
        token: tokens.sales,
        body: { insurer: 'Demo General Insurance', policyNumber: 'DGI/TEST/1', feePaidOn: today, feeReceipt: 'R-1' },
      });
      assert.deepEqual([insured.status, insured.body.data.feeStatus], [200, 'paid']);
      const clash = await submit('mh26091800142');
      assert.deepEqual([clash.status, fieldOf(clash)], [409, 'applicationNumber']);
      const done = await submit('MH-TEST-0001');
      // VAHAN is not connected, so submitting approves the application and allots the first free number at once.
      assert.deepEqual(
        [done.status, done.body.data.stage, done.body.data.applicationNumber, done.body.data.decidedOn, done.body.data.registrationNumber, done.body.data.numberAllottedOn],
        [200, 'number_allotted', 'MH-TEST-0001', today, 'MH12AA0001', today],
      );
      assert.equal((await call('PATCH', `/registrations/${reg}/checklist/form_20`, { token: tokens.sales, body: { done: false } })).status, 409);
      const office = await call<ApiErrorResponse>('PATCH', `/registrations/${reg}`, { token: tokens.sales, body: { rtoOffice: 'MH-14 Pimpri' } });
      assert.deepEqual([office.status, fieldOf(office)], [400, 'rtoOffice']);
      assert.equal((await call('DELETE', `/registrations/${reg}`, { token: tokens.admin })).status, 409);
    });

    it('seed applications still waiting: an open objection blocks approval; a rejection needs a reason', async () => {
      const reg = 'REG-0004';
      const remark = await call<ApiResponse<RegistrationDetail>>('POST', `/registrations/${reg}/remarks`, {
        token: tokens.sales,
        body: { recordedOn: today, text: 'Photo unclear', objection: true },
      });
      assert.equal(remark.body.data.openObjections, 1);
      const decide = (body: object) => call<ApiResponse<RegistrationDetail> & ApiErrorResponse>('POST', `/registrations/${reg}/decision`, { token: tokens.sales, body });
      assert.equal((await decide({ status: 'approved', on: today })).status, 409);
      const noReason = await decide({ status: 'rejected', on: today });
      assert.deepEqual([noReason.status, fieldOf(noReason)], [400, 'note']);
      assert.equal((await decide({ status: 'pending', on: today })).body.data.stage, 'pending');
      const resolved = await call<ApiResponse<RegistrationDetail>>('POST', `/registrations/${reg}/remarks/1/resolve`, { token: tokens.sales, body: { resolvedOn: today } });
      assert.equal(resolved.body.data.openObjections, 0);
      assert.equal((await decide({ status: 'approved', on: today })).body.data.stage, 'approved');
    });

    it('the allotted number can be corrected (valid and unique) until the RC; then the RC in order', async () => {
      const allot = (registrationNumber: string) =>
        call<ApiResponse<RegistrationDetail> & ApiErrorResponse>('POST', `/registrations/${reg}/number`, { token: tokens.sales, body: { registrationNumber, allottedOn: today } });
      const rc = (stage: string) => call<ApiResponse<RegistrationDetail>>('POST', `/registrations/${reg}/rc`, { token: tokens.sales, body: { stage, on: today } });
      const bad = await allot('MH12AB12');
      assert.deepEqual([bad.status, fieldOf(bad)], [400, 'registrationNumber']);
      const taken = await allot('mh 12 vk 4521');
      assert.deepEqual([taken.status, fieldOf(taken)], [409, 'registrationNumber']);
      const ok = await allot('mh 12 xy 0001');
      assert.deepEqual([ok.status, ok.body.data.registrationNumber, ok.body.data.stage], [200, 'MH12XY0001', 'number_allotted']);
      const tell = (kind: string) => call<ApiResponse<RegistrationDetail>>('POST', `/registrations/${reg}/customer-updates`, { token: tokens.sales, body: { kind } });
      assert.equal((await tell('rc')).status, 409, 'no RC yet');
      assert.deepEqual((await tell('number')).body.data.customerUpdates?.map((u) => u.kind), ['number']);
      assert.equal((await tell('number')).status, 409, 'told once');
      assert.equal((await rc('received')).status, 409);
      assert.equal((await rc('generated')).body.data.stage, 'rc_generated');
      const received = await rc('received');
      assert.equal(received.body.data.stage, 'rc_received');
      assert.deepEqual(
        received.body.data.history.map((h) => h.kind),
        ['preparing', 'fee_paid', 'submitted', 'approved', 'number_allotted', 'number_allotted', 'customer_told', 'rc_generated', 'rc_received'],
      );
      assert.ok(received.body.data.history.every((h) => h.source === 'manual'));
      assert.equal((await allot('MH12XY0002')).status, 409, 'fixed once the RC is generated');
    });

    it('only a registration not yet submitted can be deleted, by an Administrator', async () => {
      assert.equal((await call('DELETE', '/registrations/REG-0005', { token: tokens.sales })).status, 403);
      assert.equal((await call('DELETE', '/registrations/REG-0004', { token: tokens.admin })).status, 409);
      assert.equal((await call('DELETE', '/registrations/REG-0005', { token: tokens.admin })).status, 204);
      assert.equal((await call('GET', '/registrations/REG-0005', { token: tokens.sales })).status, 404);
    });
  });

  describe('data integrity after every test above', () => {
    it('every record still agrees across modules', async () => {
      assert.deepEqual(integrityProblems(await loadDataSet(dataDir, SEED_DIR)), []);
    });
  });
});
