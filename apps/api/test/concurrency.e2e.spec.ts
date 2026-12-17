import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { ApiResponse, BookingDetail, LoginResponse, QuotationView } from '@erp/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { todayInIndia } from '../src/common/dates';
import { makeTempDir, SEED_DIR } from './helpers';
import { integrityProblems, loadDataSet } from './integrity';

/**
 * Simultaneous requests: a rule checked in one collection and written in another (a vehicle held by one booking,
 * one invoice per booking, payments within the balance) must still hold when requests arrive at the same moment.
 */
describe('Simultaneous requests (end to end)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let dataDir: string;
  let cleanup: () => Promise<void>;
  const token: Record<'sales' | 'inventory' | 'accounts', string> = { sales: '', inventory: '', accounts: '' };
  const today = todayInIndia();
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 15 * 86_400_000).toISOString().slice(0, 10);

  async function call<T>(method: string, path: string, auth: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', Authorization: `Bearer ${auth}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
  }
  const statuses = (results: { status: number }[]) => results.map((r) => r.status).sort();

  before(async () => {
    const temp = await makeTempDir();
    cleanup = temp.cleanup;
    dataDir = temp.dir;
    process.env.NODE_ENV = 'test';
    process.env.MOCK_DATA_DIR = SEED_DIR;
    process.env.MOCK_DATA_RUNTIME_DIR = temp.dir;
    app = await NestFactory.create(AppModule, { logger: false });
    configureApp(app);
    await app.listen(0);
    baseUrl = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api`;
    const login = async (email: string) =>
      (await call<ApiResponse<LoginResponse>>('POST', '/auth/login', '', { email, password: 'Demo@123' })).body.data.token;
    token.sales = await login('priya.sharma@demomotors.in');
    token.inventory = await login('amit.patil@demomotors.in');
    token.accounts = await login('sneha.iyer@demomotors.in');
  });

  after(async () => {
    await app?.close();
    await cleanup?.();
  });

  it('one vehicle allocated to two bookings at once: only one succeeds', async () => {
    // Two confirmed bookings waiting for a Sedan VX: create them from accepted quotations.
    const book = async (customerId: string) => {
      const q = await call<ApiResponse<QuotationView>>('POST', '/sales/quotations', token.sales, {
        customerId, model: 'Sedan', variant: 'VX', colour: 'Pristine White', quotationDate: today, validUntil: soon,
        exShowroomPrice: 12_80_000, registrationCharges: 0, insuranceCharges: 0, accessoriesCharges: 0, extendedWarrantyCharges: 0, otherCharges: 0, discount: 0,
      });
      await call('POST', `/sales/quotations/${q.body.data.id}/status`, token.sales, { status: 'accepted' });
      const b = await call<ApiResponse<BookingDetail>>('POST', `/sales/quotations/${q.body.data.id}/convert`, token.sales, {
        bookingAmount: 10_000, paymentMode: 'upi', expectedDeliveryDate: soon,
      });
      assert.equal(b.status, 201, JSON.stringify(b.body));
      return b.body.data.id;
    };
    const first = await book('CUS-0002');
    const second = await book('CUS-0003');
    const options = (await call<{ data: { id: string }[] }>('GET', `/sales/bookings/${first}/allocation-options`, token.inventory)).body.data;
    const vehicle = options[0];
    assert.ok(vehicle, `a free Sedan VX in Pristine White: ${JSON.stringify(options)}`);

    const results = await Promise.all([first, second].map((id) => call('POST', `/sales/bookings/${id}/allocate`, token.inventory, { vehicleId: vehicle.id })));
    assert.deepEqual(statuses(results), [200, 409]);
  });

  it('two invoices for one booking at once: only one is raised', async () => {
    const results = await Promise.all([1, 2].map(() => call('POST', '/finance/invoices', token.accounts, { bookingId: 'BKG-0015' })));
    assert.deepEqual(statuses(results), [201, 409]);
  });

  it('two payments that together exceed the balance: the second is refused', async () => {
    const booking = (await call<ApiResponse<BookingDetail>>('GET', '/sales/bookings/BKG-0016', token.accounts)).body.data;
    const half = Math.ceil(booking.outstanding / 2) + 1;
    const results = await Promise.all(
      [1, 2].map(() => call('POST', '/sales/bookings/BKG-0016/payments', token.accounts, { amount: half, mode: 'cash', receivedOn: today })),
    );
    assert.deepEqual(statuses(results), [201, 400]);
  });

  it('the data still agrees across modules', async () => {
    assert.deepEqual(integrityProblems(await loadDataSet(dataDir, SEED_DIR)), []);
  });
});
