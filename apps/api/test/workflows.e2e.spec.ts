import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type {
  ApiErrorResponse,
  ApiResponse,
  BookingDetail,
  ConvertLeadResponse,
  Customer,
  EmployeeView,
  FinanceSummary,
  FollowUp,
  FollowUpView,
  InventorySummary,
  InvoiceDetail,
  LeadView,
  LeadsSummary,
  LoginResponse,
  QuotationView,
  SalesExecutive,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TeamSummary,
  TestDrive,
  TestDriveView,
  User,
  Vehicle,
  VehicleDetail,
  RegistrationView,
} from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { todayInIndia } from '../src/common/dates';
import { makeTempDir, SEED_DIR } from './helpers';
import { integrityProblems, loadDataSet } from './integrity';

/**
 * Phase 5 workflow integration: the four core workflows run across modules on one fresh copy of the seed data,
 * checking after each step that every module (and the Dashboard) shows the same facts. Steps run in order.
 */
describe('Workflows across modules (end to end)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataDir: string;
  let cleanup: () => Promise<void>;
  const tokens: Record<'admin' | 'sales' | 'inventory' | 'accounts', string> = { admin: '', sales: '', inventory: '', accounts: '' };
  const today = todayInIndia();
  const inDays = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  async function call<T>(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${baseUrl}${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T & ApiErrorResponse };
  }
  const data = async <T>(path: string, token = tokens.admin) => {
    const res = await call<ApiResponse<T>>('GET', path, { token });
    assert.equal(res.status, 200, `GET ${path}`);
    return res.body.data;
  };
  const login = async (email: string, password = 'Demo@123') => call<ApiResponse<LoginResponse>>('POST', '/auth/login', { body: { email, password } });
  const fieldOf = (res: { body: ApiErrorResponse }) => res.body.details?.[0]?.field;

  /** The figures each module shows, read together so they can be compared. */
  async function figures() {
    const range = `from=${today}&to=${today}`;
    const [sales, stock, leads, inventory, finance] = await Promise.all([
      data<SalesSummary>(`/dashboard/sales?${range}`),
      data<StockSummary>('/dashboard/stock'),
      data<LeadsSummary>(`/dashboard/leads?${range}`),
      data<InventorySummary>('/inventory/summary'),
      data<FinanceSummary>(`/finance/summary?${range}`),
    ]);
    // The Dashboard and the owning modules agree.
    assert.equal(stock.inStock, inventory.available, 'Dashboard stock = Inventory available');
    assert.equal(stock.allotted, inventory.reserved, 'Dashboard reserved = Inventory reserved');
    assert.equal(sales.receivables, finance.receivables.amount, 'Dashboard outstanding = Finance receivables');
    assert.equal(sales.collected, finance.collected.amount, 'Dashboard collected = Finance collected');
    return { sales, stock, leads, inventory, finance };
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
    tokens.admin = (await login('admin@demomotors.in')).body.data.token;
    tokens.sales = (await login('priya.sharma@demomotors.in')).body.data.token;
    tokens.inventory = (await login('amit.patil@demomotors.in')).body.data.token;
    tokens.accounts = (await login('sneha.iyer@demomotors.in')).body.data.token;
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  // State carried from step to step.
  let start: Awaited<ReturnType<typeof figures>>;
  const vehicleIds: string[] = [];
  let leadId = '';
  let customerId = '';
  let bookingId = '';
  let secondBookingId = '';
  let secondLeadId = '';
  let blockingTestDrive = '';
  let invoice: InvoiceDetail;

  describe('B. Vehicle management: added, received, inspected, available', () => {
    it('two incoming vehicles become available only after arrival and inspection', async () => {
      start = await figures();
      for (const n of [1, 2]) {
        const created = await call<ApiResponse<VehicleDetail>>('POST', '/inventory/vehicles', {
          token: tokens.inventory,
          body: { variantId: 'VAR-0005', vin: `MA1HB21ZXRK95000${n}`, engineNumber: `NVKPHB2195000${n}`, colour: 'Fiery Red', purchasePrice: 7_10_000, expectedOn: today },
        });
        assert.equal(created.status, 201);
        assert.equal(created.body.data.stockState, 'incoming');
        vehicleIds.push(created.body.data.id);
      }
      let now = await figures();
      assert.equal(now.stock.inTransit, start.stock.inTransit + 2);
      assert.equal(now.stock.inStock, start.stock.inStock, 'not available while in transit');

      for (const id of vehicleIds) {
        assert.equal((await call('POST', `/inventory/vehicles/${id}/receive`, { token: tokens.inventory, body: { receivedOn: today } })).status, 201);
        const inspected = await call<ApiResponse<VehicleDetail>>('POST', `/inventory/vehicles/${id}/inspect`, {
          token: tokens.inventory, body: { result: 'passed', inspectedOn: today },
        });
        assert.equal(inspected.body.data.stockState, 'available');
      }
      now = await figures();
      assert.equal(now.stock.inStock, start.stock.inStock + 2);
      assert.equal(now.stock.inTransit, start.stock.inTransit);
    });
  });

  describe('A. Customer to sale: lead, history, customer', () => {
    it('a lead is assigned to an active sales executive, followed up and test driven', async () => {
      const executives = await data<SalesExecutive[]>('/crm/sales-executives', tokens.sales);
      assert.ok(executives.some((e) => e.id === 'EMP-0002' && e.assignable));
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales,
        body: { fullName: 'Kiran Bhosale', phone: '9800005501', source: 'walk_in', status: 'new', enquiryDate: today, modelOfInterest: 'Hatchback ZX', assignedToId: 'EMP-0002' },
      });
      assert.equal(lead.status, 201);
      leadId = lead.body.data.id;

      const before = await figures();
      assert.equal(before.leads.activeLeads, start.leads.activeLeads + 1);
      const followUp = await call<ApiResponse<FollowUp>>('POST', '/crm/follow-ups', {
        token: tokens.sales, body: { leadId, dueOn: today, channel: 'call', purpose: 'Arrange a test drive' },
      });
      assert.equal((await figures()).leads.pendingFollowUps, before.leads.pendingFollowUps + 1, 'Dashboard shows the pending follow-up');
      await call('POST', `/crm/follow-ups/${followUp.body.data.id}/complete`, { token: tokens.sales, body: { outcome: 'Test drive booked' } });
      assert.equal((await figures()).leads.pendingFollowUps, before.leads.pendingFollowUps);

      const drive = await call<ApiResponse<TestDrive>>('POST', '/crm/test-drives', {
        token: tokens.sales, body: { leadId, vehicleId: vehicleIds[0], scheduledOn: today, scheduledTime: '18:00', salesExecutiveId: 'EMP-0002' },
      });
      assert.equal(drive.status, 201, JSON.stringify(drive.body));
      const done = await call<ApiResponse<TestDrive>>('PATCH', `/crm/test-drives/${drive.body.data.id}`, {
        token: tokens.sales, body: { status: 'completed', feedback: 'Liked the ride', rating: 5 },
      });
      assert.equal(done.body.data.status, 'completed');
      assert.equal((await data<LeadView>(`/crm/leads/${leadId}`, tokens.sales)).status, 'interested');
    });

    it('converting the lead creates the customer and keeps the follow-up and test drive history', async () => {
      const converted = await call<ApiResponse<ConvertLeadResponse>>('POST', `/crm/leads/${leadId}/convert`, { token: tokens.sales });
      assert.equal(converted.status, 200);
      assert.equal(converted.body.data.customerCreated, true);
      customerId = converted.body.data.customer.id;
      const followUps = await data<FollowUpView[]>(`/crm/follow-ups?customerId=${customerId}`, tokens.sales);
      const drives = await data<TestDriveView[]>(`/crm/test-drives?customerId=${customerId}`, tokens.sales);
      assert.deepEqual([followUps.length, drives.length], [1, 1]);
      assert.equal((await figures()).leads.activeLeads, start.leads.activeLeads, 'a converted lead is no longer active');
    });
  });

  describe('A/B. Quotation, booking and allocation', () => {
    const quotation = (customer: string) => ({
      customerId: customer, salesExecutiveId: 'EMP-0002', model: 'Hatchback', variant: 'ZX', colour: 'Fiery Red', quotationDate: today, validUntil: inDays(15),
      exShowroomPrice: 7_90_000, registrationCharges: 86_900, insuranceCharges: 27_700, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 1_500, discount: 5_000,
    });
    const book = async (customer: string) => {
      const q = await call<ApiResponse<QuotationView>>('POST', '/sales/quotations', { token: tokens.sales, body: quotation(customer) });
      assert.equal(q.status, 201);
      await call('POST', `/sales/quotations/${q.body.data.id}/status`, { token: tokens.sales, body: { status: 'accepted' } });
      const booking = await call<ApiResponse<BookingDetail>>('POST', `/sales/quotations/${q.body.data.id}/convert`, {
        token: tokens.sales, body: { bookingAmount: 25_000, paymentMode: 'upi', expectedDeliveryDate: inDays(20) },
      });
      assert.equal(booking.status, 201, JSON.stringify(booking.body));
      return booking.body.data;
    };

    it('a booking takes the agreed price and keeps the sales executive', async () => {
      const booking = await book(customerId);
      bookingId = booking.id;
      assert.deepEqual([booking.status, booking.customerId, booking.salesExecutiveId], ['confirmed', customerId, 'EMP-0002']);
      assert.deepEqual([booking.payable, booking.received, booking.outstanding], [9_01_100, 25_000, 8_76_100]);
      assert.equal((await figures()).sales.salesCount, start.sales.salesCount, 'a booking is not a sale');
    });

    it("an existing customer's open enquiry for the model is closed by their booking", async () => {
      const customer = await data<Customer>('/crm/customers/CUS-0004', tokens.sales);
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token: tokens.sales,
        body: { fullName: customer.fullName, phone: customer.phone, source: 'phone', status: 'contacted', enquiryDate: today, modelOfInterest: 'Hatchback', assignedToId: 'EMP-0002' },
      });
      secondLeadId = lead.body.data.id;
      assert.equal(lead.body.data.customerId, 'CUS-0004');
      const before = await figures();
      secondBookingId = (await book('CUS-0004')).id;
      const closed = await data<LeadView>(`/crm/leads/${secondLeadId}`, tokens.sales);
      assert.deepEqual([closed.status, closed.convertedOn], ['converted', today]);
      assert.equal((await figures()).leads.activeLeads, before.leads.activeLeads - 1, 'demand is not counted as a lead and a booking');
    });

    it('allocation reserves a vehicle in Inventory, and a vehicle cannot be allocated twice', async () => {
      const options = await data<Vehicle[]>(`/sales/bookings/${bookingId}/allocation-options`, tokens.inventory);
      assert.ok(vehicleIds.every((id) => options.some((v) => v.id === id)));
      const allocate = (booking: string, vehicleId: string) =>
        call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${booking}/allocate`, { token: tokens.inventory, body: { vehicleId } });

      assert.equal((await allocate(bookingId, vehicleIds[0])).status, 200);
      const duplicate = await allocate(secondBookingId, vehicleIds[0]);
      assert.equal(duplicate.status, 409);
      assert.match(duplicate.body.message, /already allocated/);
      assert.equal((await allocate(secondBookingId, vehicleIds[1])).status, 200);

      const reserved = await data<VehicleDetail>(`/inventory/vehicles/${vehicleIds[0]}`, tokens.inventory);
      assert.deepEqual([reserved.status, reserved.stockState, reserved.booking?.id], ['allotted', 'reserved', bookingId]);
      const now = await figures();
      assert.equal(now.stock.allotted, start.stock.allotted + 2);
      assert.equal(now.stock.inStock, start.stock.inStock);
      const drive = await call('POST', '/crm/test-drives', {
        token: tokens.sales, body: { customerId, vehicleId: vehicleIds[1], scheduledOn: inDays(1), scheduledTime: '11:00', salesExecutiveId: 'EMP-0002' },
      });
      assert.equal(drive.status, 400, 'a reserved vehicle is not offered for test drives');
    });

    it('cancelling a booking releases its reservation; a cancelled booking never becomes a sale', async () => {
      const cancelled = await call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${secondBookingId}/cancel`, {
        token: tokens.sales, body: { reason: 'Customer postponed the purchase' },
      });
      assert.equal(cancelled.status, 200);
      const released = await data<Vehicle>(`/inventory/vehicles/${vehicleIds[1]}`, tokens.inventory);
      assert.equal(released.status, 'in_stock');
      const now = await figures();
      assert.deepEqual([now.stock.allotted, now.stock.inStock], [start.stock.allotted + 1, start.stock.inStock + 1]);

      const deliver = await call('POST', `/sales/bookings/${secondBookingId}/deliver`, { token: tokens.sales, body: { deliveredOn: today } });
      assert.equal(deliver.status, 400);
      const invoice = await call('POST', '/finance/invoices', { token: tokens.accounts, body: { bookingId: secondBookingId } });
      assert.deepEqual([invoice.status, fieldOf(invoice)], [400, 'bookingId']);
      const payment = await call('POST', `/sales/bookings/${secondBookingId}/payments`, { token: tokens.accounts, body: { amount: 1_000, mode: 'cash', receivedOn: today } });
      assert.equal(payment.status, 400);
      assert.equal(now.sales.salesCount, start.sales.salesCount);
    });
  });

  describe('C. Financial management: invoice, payments, balances', () => {
    it('the invoice is raised from the booking price and links the booking amount', async () => {
      const before = await figures();
      assert.equal((await call('POST', '/finance/invoices', { token: tokens.sales, body: { bookingId } })).status, 403);
      const tasks = await data<TasksSummary>('/dashboard/tasks', tokens.accounts);
      assert.ok(tasks.tasks.some((t) => t.type === 'issue_invoice' && t.recordId === bookingId), 'Dashboard asks Accounts to invoice');

      const created = await call<ApiResponse<InvoiceDetail>>('POST', '/finance/invoices', { token: tokens.accounts, body: { bookingId } });
      assert.equal(created.status, 201);
      invoice = created.body.data;
      assert.equal(invoice.totalAmount, 9_01_100, 'booking price flows into Finance');
      assert.deepEqual([invoice.customerId, invoice.vehicleId, invoice.received, invoice.outstanding, invoice.paymentStatus], [customerId, vehicleIds[0], 25_000, 8_76_100, 'partially_paid']);
      assert.deepEqual(invoice.payments.map((p) => [p.purpose, p.invoiceId]), [['booking_amount', invoice.id]]);
      assert.equal((await call('POST', '/finance/invoices', { token: tokens.accounts, body: { bookingId } })).status, 409, 'one active invoice per booking');

      const booking = await data<BookingDetail>(`/sales/bookings/${bookingId}`, tokens.sales);
      assert.equal(booking.invoice?.id, invoice.id);
      const registrations = await data<RegistrationView[]>(`/registrations?bookingId=${bookingId}`, tokens.sales);
      assert.deepEqual(registrations.map((r) => [r.stage, r.vehicleId, r.history[0].by]), [['preparing', vehicleIds[0], 'Sneha Iyer']], 'its registration starts by itself');
      const now = await figures();
      assert.equal(now.sales.receivables, before.sales.receivables + 8_76_100);
      assert.equal(now.sales.revenue, before.sales.revenue, 'invoicing is not revenue');
      const after = await data<TasksSummary>('/dashboard/tasks', tokens.accounts);
      assert.ok(!after.tasks.some((t) => t.type === 'issue_invoice' && t.recordId === bookingId));
      const cancel = await call('POST', `/sales/bookings/${bookingId}/cancel`, { token: tokens.sales, body: { reason: 'Changed mind' } });
      assert.equal(cancel.status, 409, 'an invoiced booking cannot be cancelled in Sales');
    });

    it('payments are linked to the invoice and update every balance; overpayment is refused', async () => {
      const before = await figures();
      const pay = (amount: number, path = '/finance/payments', token = tokens.accounts) =>
        call<ApiResponse<unknown>>('POST', path, { token, body: { ...(path === '/finance/payments' ? { invoiceId: invoice.id } : {}), amount, mode: 'bank_transfer', receivedOn: today } });
      assert.equal((await pay(1_000, '/finance/payments', tokens.inventory)).status, 403);
      const over = await pay(8_76_101);
      assert.deepEqual([over.status, fieldOf(over)], [400, 'amount']);

      assert.equal((await pay(5_00_000)).status, 201);
      assert.equal((await pay(3_76_100, `/sales/bookings/${bookingId}/payments`)).status, 201, 'a payment taken in Sales');
      const paid = await data<InvoiceDetail>(`/finance/invoices/${invoice.id}`, tokens.accounts);
      assert.deepEqual([paid.received, paid.outstanding, paid.paymentStatus], [9_01_100, 0, 'paid']);
      assert.ok(paid.payments.every((p) => p.invoiceId === invoice.id), 'Sales payments are linked to the invoice too');
      const booking = await data<BookingDetail>(`/sales/bookings/${bookingId}`, tokens.sales);
      assert.deepEqual([booking.received, booking.outstanding], [9_01_100, 0]);

      const now = await figures();
      assert.equal(now.sales.collected, before.sales.collected + 8_76_100);
      assert.equal(now.sales.receivables, before.sales.receivables - 8_76_100);
      assert.equal(now.sales.revenue, before.sales.revenue, 'payments are not revenue');
      assert.equal((await pay(1)).status, 400, 'nothing left to pay');
    });
  });

  describe('A/B/C. Delivery completes the sale', () => {
    it('the delivery checklist is completed; the twin vehicle gets a test drive for later', async () => {
      const drive = await call<ApiResponse<TestDrive>>('POST', '/crm/test-drives', {
        token: tokens.sales, body: { leadId: 'LEAD-0015', vehicleId: vehicleIds[1], scheduledOn: inDays(2), scheduledTime: '10:00', salesExecutiveId: 'EMP-0002' },
      });
      assert.equal(drive.status, 201, JSON.stringify(drive.body));
      blockingTestDrive = drive.body.data.id;
      const prepared = await call<ApiResponse<BookingDetail>>('PATCH', `/sales/bookings/${bookingId}/delivery`, {
        token: tokens.sales, body: { pdiDone: true, documentsReady: true },
      });
      assert.equal(prepared.body.data.readiness.ready, true);
    });

    it('delivery marks the vehicle sold and the sale counts once on the Dashboard, at the invoice taxable value', async () => {
      const before = await figures();
      const done = await call<ApiResponse<BookingDetail>>('POST', `/sales/bookings/${bookingId}/deliver`, {
        token: tokens.sales, body: { deliveredOn: today, handedOverById: 'EMP-0002' },
      });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual([done.body.data.status, done.body.data.vehicle?.status], ['completed', 'sold']);

      const now = await figures();
      assert.equal(now.sales.salesCount, before.sales.salesCount + 1);
      assert.equal(now.sales.revenue, before.sales.revenue + invoice.taxableAmount, 'revenue excludes GST, as on the invoice');
      assert.equal(now.sales.gstAmount, before.sales.gstAmount + invoice.gstAmount + invoice.cessAmount);
      assert.equal(now.sales.recentSales.filter((s) => s.bookingId === bookingId).length, 1);
      assert.equal(now.sales.recentSales.find((s) => s.bookingId === bookingId)?.salesExecutiveName, 'Priya Sharma');
      assert.equal(now.stock.allotted, before.stock.allotted - 1);
      assert.equal(now.inventory.deliveredThisMonth, before.inventory.deliveredThisMonth + 1);
      assert.equal(now.sales.collected, before.sales.collected, 'delivery collects nothing');

      assert.equal((await call('POST', `/sales/bookings/${bookingId}/deliver`, { token: tokens.sales, body: { deliveredOn: today } })).status, 400, 'not twice');
      assert.equal((await call('POST', `/finance/invoices/${invoice.id}/cancel`, { token: tokens.accounts, body: { reason: 'Wrong address' } })).status, 409);
      assert.equal((await call('DELETE', `/inventory/vehicles/${vehicleIds[0]}`, { token: tokens.admin })).status, 409);
      const sold = await call('POST', `/crm/test-drives`, {
        token: tokens.sales, body: { customerId, vehicleId: vehicleIds[0], scheduledOn: inDays(1), scheduledTime: '12:00', salesExecutiveId: 'EMP-0002' },
      });
      assert.equal(sold.status, 400, 'a sold vehicle is not test driven');
    });

    it('a vehicle with a scheduled test drive cannot be handed over', async () => {
      // A third booking on the second vehicle, which has the test drive above.
      const q = await call<ApiResponse<QuotationView>>('POST', '/sales/quotations', {
        token: tokens.sales,
        body: {
          customerId: 'CUS-0006', salesExecutiveId: 'EMP-0002', model: 'Hatchback', variant: 'ZX', colour: 'Fiery Red', quotationDate: today, validUntil: inDays(15),
          exShowroomPrice: 7_90_000, registrationCharges: 0, insuranceCharges: 0, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 0,
        },
      });
      await call('POST', `/sales/quotations/${q.body.data.id}/status`, { token: tokens.sales, body: { status: 'accepted' } });
      const booking = await call<ApiResponse<BookingDetail>>('POST', `/sales/quotations/${q.body.data.id}/convert`, {
        token: tokens.sales, body: { bookingAmount: 7_90_000, paymentMode: 'bank_transfer', expectedDeliveryDate: inDays(5) },
      });
      assert.equal(booking.status, 201, JSON.stringify(booking.body));
      const id = booking.body.data.id;
      assert.equal((await call('POST', `/sales/bookings/${id}/allocate`, { token: tokens.inventory, body: { vehicleId: vehicleIds[1] } })).status, 200);
      await call('PATCH', `/sales/bookings/${id}/delivery`, { token: tokens.sales, body: { pdiDone: true, documentsReady: true } });

      const blocked = await call('POST', `/sales/bookings/${id}/deliver`, { token: tokens.sales, body: { deliveredOn: today } });
      assert.equal(blocked.status, 409);
      assert.match(blocked.body.message, new RegExp(`test drive scheduled .*${blockingTestDrive}`));
      await call('PATCH', `/crm/test-drives/${blockingTestDrive}`, { token: tokens.sales, body: { status: 'cancelled' } });
      assert.equal((await call('POST', `/sales/bookings/${id}/deliver`, { token: tokens.sales, body: { deliveredOn: today } })).status, 200);
    });
  });

  describe('D. Employee management: users, roles, inactive staff', () => {
    let employeeId = '';
    let token = '';
    let theirLead = '';

    it('a new sales employee gets an account with a role and is offered for assignments', async () => {
      const employee = await call<ApiResponse<EmployeeView>>('POST', '/employees', {
        token: tokens.admin,
        body: { fullName: 'Rohit Pawar', designation: 'Sales Consultant', departmentId: 'DEP-0002', phone: '9822005501', email: 'rohit.pawar@demomotors.in', joinedOn: today },
      });
      assert.equal(employee.status, 201);
      employeeId = employee.body.data.id;
      const noRole = await call('POST', '/admin/users', {
        token: tokens.admin, body: { name: 'Rohit Pawar', email: 'rohit.pawar@demomotors.in', password: 'Password1', employeeId },
      });
      assert.deepEqual([noRole.status, fieldOf(noRole)], [400, 'role'], 'every user needs a role');
      const user = await call<ApiResponse<User>>('POST', '/admin/users', {
        token: tokens.admin, body: { name: 'Rohit Pawar', email: 'rohit.pawar@demomotors.in', role: 'sales_executive', password: 'Password1', employeeId },
      });
      assert.equal(user.status, 201);
      const second = await call('POST', '/admin/users', {
        token: tokens.admin, body: { name: 'Rohit P', email: 'rohit.p@demomotors.in', role: 'sales_executive', password: 'Password1', employeeId },
      });
      assert.deepEqual([second.status, fieldOf(second)], [409, 'employeeId']);

      token = (await login('rohit.pawar@demomotors.in', 'Password1')).body.data.token;
      assert.equal((await call('GET', '/crm/leads', { token })).status, 200);
      assert.equal((await call('GET', '/finance/invoices', { token })).status, 403, 'the role limits the modules');
      assert.equal((await call('GET', '/employees', { token })).status, 403);
      const executives = await data<SalesExecutive[]>('/crm/sales-executives', tokens.sales);
      assert.ok(executives.some((e) => e.id === employeeId && e.assignable));
      const lead = await call<ApiResponse<LeadView>>('POST', '/crm/leads', {
        token, body: { fullName: 'Asha Kale', phone: '9800005502', source: 'walk_in', status: 'new', enquiryDate: today, assignedToId: employeeId },
      });
      assert.equal(lead.status, 201);
      theirLead = lead.body.data.id;
    });

    it('making the employee inactive ends their access at once and stops new work', async () => {
      const team = await data<TeamSummary>('/dashboard/team');
      assert.equal((await call('POST', `/employees/${employeeId}/status`, { token: tokens.admin, body: { status: 'inactive' } })).status, 200);

      assert.equal((await call('GET', '/crm/leads', { token })).status, 401, 'the open session ends');
      assert.equal((await login('rohit.pawar@demomotors.in', 'Password1')).status, 401);
      const enable = await call('PATCH', `/admin/users/${(await data<EmployeeView>(`/employees/${employeeId}`)).account?.userId}`, { token: tokens.admin, body: { active: true } });
      assert.equal(enable.status, 400, 'access cannot be re-enabled while inactive');

      const executives = await data<SalesExecutive[]>('/crm/sales-executives', tokens.sales);
      assert.ok(!executives.some((e) => e.id === employeeId && e.assignable));
      const assign = await call('PATCH', '/crm/leads/LEAD-0015', { token: tokens.sales, body: { assignedToId: employeeId } });
      assert.deepEqual([assign.status, fieldOf(assign)], [400, 'assignedToId']);
      const keep = await call('PATCH', `/crm/leads/${theirLead}`, { token: tokens.sales, body: { notes: 'Reassign soon' } });
      assert.equal(keep.status, 200, 'existing assignments stay');
      assert.equal((await data<TeamSummary>('/dashboard/team')).activeEmployees, team.activeEmployees - 1);
    });

    it('roles are enforced across module boundaries', async () => {
      const denied: [keyof typeof tokens, string, string][] = [
        ['accounts', 'POST', `/sales/bookings/BKG-0016/allocate`],
        ['inventory', 'POST', '/crm/leads'],
        ['sales', 'GET', '/finance/summary'],
        ['sales', 'POST', `/inventory/vehicles/${vehicleIds[1]}/inspect`],
        ['accounts', 'GET', '/employees/attendance'],
        ['inventory', 'GET', '/dashboard/sales'],
      ];
      for (const [role, method, path] of denied) {
        assert.equal((await call(method, path, { token: tokens[role], body: method === 'POST' ? {} : undefined })).status, 403, `${role} ${method} ${path}`);
      }
      assert.equal((await call('GET', '/sales/bookings/BKG-9999', { token: tokens.sales })).status, 404);
    });
  });

  describe('Data integrity after the workflows', () => {
    it('every record still agrees across modules', async () => {
      assert.deepEqual(integrityProblems(await loadDataSet(dataDir, SEED_DIR)), []);
      const employees = await data<EmployeeView[]>('/employees?status=inactive');
      assert.ok(employees.length >= 2);
      const users = await data<User[]>('/admin/users');
      assert.ok(users.filter((u) => u.active).every((u) => !u.employeeId || !employees.some((e) => e.id === u.employeeId)), 'no active account for inactive staff');
    });
  });
});
