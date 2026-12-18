import { expect, test } from '@playwright/test';
import {
  action,
  card,
  chooseFilter,
  dialog,
  expectFieldError,
  expectNoHorizontalScroll,
  expectOptionsLoaded,
  field,
  fromMenu,
  isoPlus,
  openMenu,
  rows,
  rowStartingWith,
  settled,
  sharedPage,
  signInAs,
  USERS,
} from './support';

/**
 * Sales: quotation → booking → allocation → payments → delivery, plus lists, roles and states. One story, in order.
 * Sedan VX's indicative ex-showroom price is ₹11,45,000 (Inventory catalogue).
 */

const app = sharedPage();
let quotationPath = '/sales/quotations/QTN-0001';

test('overview: metrics, waiting bookings, availability by variant', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/sales');
  for (const text of ['Open quotations', 'Active bookings', 'Outstanding balance', 'Sales this month', 'Availability by variant']) {
    await expect(page.locator('main')).toContainText(text);
  }
  await expect(card(page, 'Bookings to act on').locator('li')).toHaveCount(4); // Waiting for a vehicle tab
  const zx = rowStartingWith(page, 'Availability by variant', 'Hatchback ZX');
  await expect(zx.locator('td')).toHaveText([/^Hatchback ZX/, '₹7,90,000', '4', '1', '1', '4']); // in stock, incoming, waiting, can book
});

test('quotations list: filters, expired status, search', async () => {
  const page = app();
  await page.goto('/sales/quotations');
  await settled(page);
  const list = rows(page, 'Quotations');
  await expect(list).toHaveCount(25);
  await chooseFilter(page, 'Status', 'Expired');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('QTN-0021');
  await chooseFilter(page, 'Status', 'Open (draft or sent)');
  await expect(list).toHaveCount(3);
  await action(page, 'Clear filters').click();
  await field(page, 'Search').fill('mpv');
  await expect(list.first()).toContainText('MPV');
  for (const row of await list.all()) await expect(row).toContainText('MPV');
});

test('new quotation: validation, price from inventory, live total, API errors on fields', async () => {
  const page = app();
  await page.goto('/sales/quotations/new');
  const form = dialog(page, 'New quotation');
  await expectOptionsLoaded(field(form, 'Customer'));
  await expectOptionsLoaded(field(form, 'Model and variant'));
  await action(form, 'Save draft').click();
  await expectFieldError(form, 'Customer', 'Customer is required');
  await expectFieldError(form, 'Model and variant', 'Model and variant is required');
  await expectFieldError(form, 'Ex-showroom price', 'Ex-showroom price is required');

  await field(form, 'Customer').selectOption('CUS-0002');
  await field(form, 'Model and variant').selectOption('Sedan|VX');
  await expect(field(form, 'Ex-showroom price')).toHaveValue('11,45,000');
  await expectOptionsLoaded(field(form, 'Colour'));
  await field(form, 'Colour').selectOption('Pristine White');
  await field(form, 'Registration (RTO)').fill('120000');
  await field(form, 'Insurance').fill('45000');
  await field(form, 'Discount').fill('10000');
  await expect(form).toContainText('₹13,00,000');

  await field(form, 'Valid until').fill(isoPlus(120));
  await action(form, 'Save draft').click();
  await expectFieldError(form, 'Valid until', /90 days/);
  await field(form, 'Valid until').fill(isoPlus(15));
  await action(form, 'Save draft').click();
  await expect(page).toHaveURL(/\/sales\/quotations\/QTN-\d{4}\?created=1$/);
  quotationPath = new URL(page.url()).pathname;
  await expect(page.locator('main')).toContainText('Quotation created.');
  await expect(page.locator('main')).toContainText('Draft');
});

test('quotation: mark sent, accept, then convert to a booking', async () => {
  const page = app();
  await action(page, 'Mark sent').click();
  await expect(page.locator('main')).toContainText('Marked as sent');
  await action(page, 'Customer accepted').click();
  await action(page, 'Create booking').click(); // the next step
  const convert = dialog(page, /^Book quotation QTN-/);
  await action(convert, 'Create booking').click();
  await expectFieldError(convert, 'Booking advance (₹)', 'Booking advance is required');
  await field(convert, 'Booking advance (₹)').fill('50000');
  await field(convert, 'Payment reference').fill('UPI-778899');
  await action(convert, 'Create booking').click();
  await expect(page).toHaveURL(/\/sales\/bookings\/BKG-\d{4}\?created=1$/);
  await expect(page.locator('h1')).toHaveText('Booking BK/26-27/0020');
  await expect(page.locator('main')).toContainText('booking advance recorded');
  await expect(card(page, 'Account')).toContainText('₹12,50,000');
  await expect(rows(page, 'Account').filter({ hasText: 'UPI-778899' })).toContainText('Booking advance');
});

test('booking: allocate a matching vehicle from stock', async () => {
  const page = app();
  await action(page, 'Allocate vehicle').click();
  const vehicle = dialog(page, 'Allocate a vehicle');
  await expectOptionsLoaded(field(vehicle, 'Allocate vehicle'));
  const options = await field(vehicle, 'Allocate vehicle').locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  expect(options).toEqual(['VEH-0018', 'VEH-0057']); // in-stock Sedan VX, Pristine White
  await field(vehicle, 'Allocate vehicle').selectOption('VEH-0018');
  await action(vehicle, 'Allocate').click();
  await expect(page.locator('main')).toContainText('VEH-0018 allocated');
  await expect(page.locator('main')).toContainText('Vehicle allocated');
});

test('booking: payment above balance blocked; admin adjustment; full payment', async () => {
  const page = app();
  const account = card(page, 'Account');
  const payment = dialog(page, 'Record a payment');
  await action(account, 'Record payment').click();
  await field(payment, 'Amount (₹)').fill('1250001');
  await action(payment, 'Record payment').click();
  await expectFieldError(payment, 'Amount (₹)', /outstanding balance of ₹12,50,000/);
  await action(payment, 'Cancel').click();
  await expect(payment).toHaveCount(0);

  await action(account, 'Adjust payable').click();
  const adjust = dialog(page, 'Adjust the payable amount');
  await field(adjust, 'Amount (₹)').fill('15000');
  await field(adjust, 'Reason').fill('Extra accessories fitted');
  await action(adjust, 'Record adjustment').click();
  await expect(page.locator('main')).toContainText('Payable now ₹13,15,000');
  await expect(account).toContainText('Extra accessories fitted');

  await action(account, 'Record payment').click();
  await expect(field(payment, 'Amount (₹)')).toHaveValue('12,65,000');
  await field(payment, 'Mode').selectOption('bank_transfer');
  await field(payment, 'Reference').fill('NEFT-12345');
  await action(payment, 'Record payment').click();
  await expect(page.locator('main')).toContainText('Outstanding now ₹0');
  await expect(account).toContainText('Paid in full');
});

test('delivery: checklist, prepare, then mark delivered completes the sale', async () => {
  const page = app();
  const delivery = card(page, 'Delivery');
  await expect(delivery.getByRole('button', { name: 'Hand over', exact: true })).toHaveCount(0);
  await action(delivery, 'Prepare handover').click();
  const prepare = dialog(page, 'Prepare the handover');
  await expect(prepare.locator('input[type=checkbox]').first()).toBeVisible(); // all() does not wait
  for (const box of await prepare.locator('input[type=checkbox]').all()) await box.check();
  await field(prepare, 'Delivery date').fill(isoPlus(2));
  await action(prepare, 'Save preparation').click();
  await expect(prepare).toHaveCount(0);
  await action(delivery, 'Hand over').click();
  await action(dialog(page, 'Hand over the vehicle'), 'Mark delivered').click();
  await expect(page.locator('main')).toContainText('Sale completed');
  await expect(page.locator('main')).toContainText('Delivered');
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel booking', exact: true })).toHaveCount(0);
  await expect(card(page, 'Booking details').getByRole('link', { name: /^VEH-0018 allocated .* delivered$/ })).toBeVisible();
});

test('dashboard: completed sale appears; booking tasks link to bookings', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  await expect(rows(page, 'Recent sales').first()).toContainText('BK/26-27/0020');
  expect(await page.locator('a[href^="/sales/bookings/BKG-"]').count()).toBeGreaterThan(0);
});

test('bookings list: status, search, payment filters', async () => {
  const page = app();
  await page.goto('/sales/bookings');
  await settled(page);
  const list = rows(page, 'Bookings');
  await expect(list).toHaveCount(20);
  await chooseFilter(page, 'Status', 'Confirmed');
  await expect(list).toHaveCount(4);
  await chooseFilter(page, 'Status', 'Active (confirmed or allocated)');
  await chooseFilter(page, 'Payment', 'Balance outstanding');
  await expect(list).toHaveCount(6);
  await action(page, 'Clear filters').click();
  await field(page, 'Search').fill('BK/26-27/0013');
  await expect(list).toHaveCount(1);
});

test('deliveries: stages with counts', async () => {
  const page = app();
  await page.goto('/sales/deliveries');
  await settled(page);
  const stage = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) });
  await stage('Awaiting vehicle').click();
  await expect(rows(page, 'Deliveries')).toHaveCount(4);
  await stage('Delivered').click();
  await expect(rows(page, 'Deliveries')).toHaveCount(12);
  await expect(rows(page, 'Deliveries').first()).toContainText('BK/26-27/0020');
  await stage('Preparing').click();
  await expect(rows(page, 'Deliveries')).toHaveCount(3);
});

test('cancel a booking with a reason', async () => {
  const page = app();
  await page.goto('/sales/bookings/BKG-0017');
  await settled(page);
  await fromMenu(page, 'Cancel booking');
  const form = dialog(page, /^Cancel booking /);
  await action(form, 'Cancel booking').click();
  await expectFieldError(form, 'Reason', 'Reason is required');
  await field(form, 'Reason').fill('Customer chose another model');
  await action(form, 'Cancel booking').click();
  await expect(page.locator('main')).toContainText('Booking cancelled');
  await expect(page.locator('main')).toContainText('Customer chose another model');
});

test('CRM customer profile: quotations, bookings and purchases', async () => {
  const page = app();
  await page.goto('/crm/customers/CUS-0002');
  await settled(page);
  await expect(card(page, 'Quotations')).toContainText('QTN-0026');
  await expect(card(page, 'Bookings and purchases')).toContainText('BK/26-27/0020');
  await expect(card(page, 'Bookings and purchases')).toContainText(/vehicles? bought/);
  await action(card(page, 'Quotations'), 'New quotation').click();
  await expect(page).toHaveURL(/\/crm\/customers\/CUS-0002$/);
  await expect(field(dialog(page, 'New quotation'), 'Customer')).toHaveValue('CUS-0002');
  await action(dialog(page, 'New quotation'), 'Close').click();
});

test('Sales Executive: quotations and bookings, no payments, allocation or adjustments', async () => {
  const page = app();
  // BKG-0015 is allocated and not yet invoiced (BKG-0013 is invoiced, so it cannot be cancelled in Sales).
  await signInAs(page, USERS.sales, '/sales/bookings/BKG-0015');
  await expect(page.locator('h1')).toHaveText('Booking BK/26-27/0015');
  await openMenu(page);
  await expect(page.getByRole('menuitem', { name: 'Cancel booking' })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const name of ['Record payment', 'Adjust payable', 'Change vehicle']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await page.goto('/sales/quotations');
  await settled(page);
  await expect(action(page, 'New quotation')).toBeVisible();
});

test('Accounts: records payments, cannot edit bookings or quotations', async () => {
  const page = app();
  await signInAs(page, USERS.accounts, '/sales/bookings/BKG-0013');
  await expect(page.locator('h1')).toHaveText('Booking BK/26-27/0013');
  await expect(page.getByRole('link', { name: 'Invoice INV/26-27/0013' })).toBeVisible();
  for (const name of ['Edit', /^More actions for /, 'Adjust payable']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await action(page, 'Record payment').click(); // the next step
  const payment = dialog(page, 'Record a payment');
  await field(payment, 'Amount (₹)').fill('100000');
  await action(payment, 'Record payment').click();
  await expect(page.locator('main')).toContainText('₹1,00,000 recorded');
  await page.goto('/sales/quotations');
  await settled(page);
  await expect(page.getByRole('button', { name: 'New quotation', exact: true })).toHaveCount(0);
});

test('Inventory: a vehicle still in transit cannot be allocated', async () => {
  const page = app();
  await signInAs(page, USERS.inventory, '/sales/bookings/BKG-0016');
  await action(page, 'Allocate vehicle').click();
  const vehicle = dialog(page, 'Allocate a vehicle');
  // VEH-0026 is in transit, so only VEH-0037 (in the yard) is offered; 05-inventory receives, inspects and then allocates VEH-0026.
  await expectOptionsLoaded(field(vehicle, 'Allocate vehicle'));
  const offered = await field(vehicle, 'Allocate vehicle').locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  expect(offered).toEqual(['VEH-0037']);
  await action(vehicle, 'Cancel').click();
});

test('not-found booking and quotation show clear messages', async () => {
  const page = app();
  await page.goto('/sales/bookings/BKG-9999');
  await expect(page.locator('main')).toContainText('Booking not found');
  await page.goto('/sales/quotations/QTN-9999');
  await expect(page.locator('main')).toContainText('Quotation not found');
});

test('mobile 375px: Sales pages have no horizontal page scroll', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/sales');
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/sales', '/sales/quotations', '/sales/quotations/new', '/sales/bookings', '/sales/bookings/BKG-0013', '/sales/deliveries', quotationPath]) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, path);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test('error state: a failing bookings list shows an error with retry', async () => {
  const page = app();
  await page.route('**/api/sales/bookings*', (route) => route.abort('connectionrefused'));
  await page.goto('/sales/bookings');
  await expect(page.locator('main')).toContainText('Try again');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
