import { expect, test } from '@playwright/test';
import {
  action,
  card,
  chooseFilter,
  dialog,
  expectFieldError,
  expectNoHorizontalScroll,
  failRequests,
  field,
  fromMenu,
  openMenu,
  rows,
  settled,
  sharedPage,
  signInAs,
  USERS,
} from './support';

/**
 * Finance: overview, invoices from bookings, payments against invoices, payment history, expenses, GST rates, roles
 * and states. One story, in order; runs after 04-sales and 05-inventory on the same data, so it only relies on
 * BKG-0015 (allocated, not invoiced in the seed) and on seed invoices those files do not touch.
 */

const app = sharedPage();

test('overview: receivables and expenses, then invoiced, payables and GST; actions float at the bottom', async () => {
  const page = app();
  await signInAs(page, USERS.accounts, '/finance');
  for (const text of ['0–15 days', '15–30 days', '30+ days']) await expect(card(page, 'Accounts receivable')).toContainText(text);
  for (const text of ['Invoiced', 'Collections', 'collected', 'outstanding']) await expect(card(page, 'Invoiced')).toContainText(text);
  await expect(card(page, 'Expenses')).toContainText('Rent');
  await expect(page.locator('main')).toContainText(/Accounts payable.*2 unpaid bills/);
  await expect(page.locator('main')).toContainText(/Output GST.*cess/);
  for (const text of ['Total revenue', 'Sales', 'Service', 'Financing', '% reached']) await expect(card(page, 'Revenue vs target')).toContainText(text);
  await expect(page.locator('main')).not.toContainText('Tax on invoices');
  const bar = page.getByRole('group', { name: 'Finance actions' });
  for (const name of ['Reports', 'New invoice']) await expect(action(bar, name)).toBeVisible();

  // Outstanding opens a box with every invoice not fully paid, largest first.
  await bar.getByRole('button', { name: /^Outstanding/ }).click();
  const owed = dialog(page, 'Outstanding invoices');
  await expect(owed.locator('[data-row]').filter({ hasText: 'INV/26-27/0013' })).toContainText('Partially paid');
  await expect(action(owed, 'See all invoices →')).toHaveAttribute('href', '/finance/invoices?paymentStatus=outstanding');
  await page.keyboard.press('Escape');
});

test('to do: an unpaid bill is marked as paid from the list', async () => {
  const page = app();
  const list = card(page, 'To do');
  await expect(list).toContainText('Pay Shree Air Tools');
  await expect(list).toContainText('₹18,500');
  await list.getByRole('button', { name: /^Mark paid: Pay Shree Air Tools/ }).click();
  await action(dialog(page, 'Mark as paid'), 'Mark paid').click();
  await expect(page.locator('main')).toContainText('₹18,500 bill marked as paid');
  await expect(list).not.toContainText('Shree Air Tools');
  await expect(page.locator('main')).toContainText(/Accounts payable.*1 unpaid bill/);
});

test('forecast: working capital, expected expenditure with funding status, and cash flow', async () => {
  const page = app();
  await page.goto('/finance/forecast');
  await expect(card(page, 'Working capital position')).toContainText(/The reserve funds \d+% of the projected requirement\. Funding gap: ₹[\d.]+ L\./); // moves with the real date
  const expenditure = card(page, 'Projected expenditure');
  await expenditure.getByText('Line items').click();
  await expect(expenditure).toContainText('Unfunded');
  for (const text of ['Cash inflows', 'Cash outflows', 'Net cash flow']) await expect(card(page, 'Cash flow forecast')).toContainText(text);
  await page.goto('/finance'); // the next tests start on the overview
});

test('reports: choose reports, format and timeframe; Excel downloads, PDF opens to print', async () => {
  const page = app();
  await action(page.getByRole('group', { name: 'Finance actions' }), 'Reports').click();
  const form = dialog(page, 'Download reports');
  await form.getByLabel(/^Finance summary/).uncheck();
  await action(form, 'Download Excel').click();
  await expect(form).toContainText('Choose at least one report');

  await form.getByLabel(/^Invoice register/).check();
  await form.getByLabel(/^Payments received/).check();
  await field(form, 'Timeframe').selectOption('custom');
  await field(form, 'From').fill('2026-12-08');
  await field(form, 'To').fill('2026-12-01');
  await action(form, 'Download Excel').click();
  await expectFieldError(form, 'To', 'To must be on or after From');

  await field(form, 'Timeframe').selectOption('this_year');
  const download = page.waitForEvent('download');
  await action(form, 'Download Excel').click();
  expect((await download).suggestedFilename()).toMatch(/^finance-reports_2026-04-01_to_\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(dialog(page, 'Download reports')).toHaveCount(0);

  await action(page.getByRole('group', { name: 'Finance actions' }), 'Reports').click();
  await form.getByLabel(/^PDF/).check();
  const popup = page.waitForEvent('popup');
  await action(form, 'Open PDF').click();
  const report = await popup;
  await expect(report.locator('h1')).toHaveText('Finance summary');
  await expect(report.locator('body')).toContainText('Invoiced (incl. GST)');
  await report.close();
});

test('invoices: list, search and status filter', async () => {
  const page = app();
  await page.goto('/finance/invoices');
  await settled(page);
  await expect(rows(page, 'Invoices')).toHaveCount(14);
  await chooseFilter(page, 'Status', 'Cancelled');
  await expect(rows(page, 'Invoices')).toHaveCount(1);
  await expect(rows(page, 'Invoices').first()).toContainText('INV/26-27/0006');
  await chooseFilter(page, 'Status', 'All invoices');
  await field(page, 'Search').fill('INV/26-27/0009');
  await expect(rows(page, 'Invoices')).toHaveCount(1);
  await expect(rows(page, 'Invoices').first()).toContainText('Paid');
  await field(page, 'Search').fill('no such invoice');
  await expect(page.locator('main')).toContainText('No invoices match these filters');
});

test('new invoice: validation, then created from BKG-0015 at its agreed price and model rate', async () => {
  const page = app();
  await page.goto('/finance/invoices/new');
  await settled(page);
  const form = dialog(page, 'New invoice');
  await action(form, 'Create invoice').click();
  await expectFieldError(form, 'Booking', 'Booking is required');
  await expect(form).not.toContainText('Waiting for a vehicle');

  await page.goto('/finance/invoices/new?bookingId=BKG-0015');
  await settled(page);
  await expect(field(form, 'Booking')).toHaveValue('BKG-0015');
  await expect(form).toContainText('₹13,52,600');
  await expect(form).toContainText('40% GST');
  await action(form, 'Create invoice').click();

  await expect(page).toHaveURL(/\/finance\/invoices\/INV-0015\?created=1$/);
  await expect(page.locator('h1')).toHaveText('Invoice INV/26-27/0015');
  await expect(page.locator('main')).toContainText('Invoice created');
  await expect(page.locator('main')).toContainText('Partially paid');
  // Details, amounts and tax in one card; no Collection card.
  await expect(card(page, 'Invoice details')).toContainText('GST 40%');
  await expect(card(page, 'Invoice details')).toContainText('₹3,37,143');
  await expect(card(page, 'Collection')).toHaveCount(0);
  await expect(rows(page, 'Payments')).toHaveCount(1); // the booking amount counts
});

test('record payment: no more than the outstanding balance; status becomes Paid', async () => {
  const page = app();
  const bar = page.getByRole('group', { name: 'Invoice actions' });
  await expect(action(bar, 'Cancel invoice')).toBeVisible();
  // A reminder ready to check and send from WhatsApp.
  await action(bar, 'Remind').click();
  const reminder = dialog(page, 'Payment reminder');
  await expect(reminder).toContainText('A balance of ₹13,21,600 is due on your invoice INV/26-27/0015');
  await expect(reminder.getByRole('link', { name: 'Open in WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/91\d{10}\?text=Dear/);
  await action(reminder, 'Close').click();
  await action(bar, 'Record payment').click(); // floating at the bottom
  const payments = dialog(page, 'Record a payment');
  await field(payments, 'Amount (₹)').fill('1321601');
  await action(payments, 'Record payment').click();
  await expectFieldError(payments, 'Amount (₹)', /outstanding balance of ₹13,21,600/);
  await field(payments, 'Amount (₹)').fill('1321600');
  await field(payments, 'Mode').selectOption('loan');
  await field(payments, 'Transaction reference').fill('HDFC-DISB-77');
  await action(payments, 'Record payment').click();
  await expect(page.locator('main')).toContainText('The invoice is paid in full.');
  await expect(page.locator('main')).toContainText('Paid');
  await expect(rows(page, 'Payments')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Record payment', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Invoice actions' })).toHaveCount(0); // paid: nothing left to do
});

test('one invoice per booking; the booking links to its invoice', async () => {
  const page = app();
  await page.goto('/finance/invoices/new?bookingId=BKG-0015');
  await settled(page);
  await expect(dialog(page, 'New invoice')).toContainText('BKG-0015 cannot be invoiced');
  await page.goto('/sales/bookings/BKG-0015');
  await settled(page);
  await page.getByRole('link', { name: 'Invoice INV/26-27/0015' }).click();
  await expect(page).toHaveURL(/\/finance\/invoices\/INV-0015$/);
});

test('payment history: search by invoice and filter by mode', async () => {
  const page = app();
  await page.goto('/finance/payments');
  await settled(page);
  await field(page, 'Search').fill('INV/26-27/0015');
  await expect(rows(page, 'Payments')).toHaveCount(2);
  await expect(page.locator('main')).toContainText('HDFC-DISB-77');
  // Both BKG-0015 payments (booking amount and the disbursement) were loans.
  await chooseFilter(page, 'Mode', 'Cash');
  await expect(page.locator('main')).toContainText('No payments match these filters');
  await chooseFilter(page, 'Mode', 'Loan disbursement');
  await expect(rows(page, 'Payments')).toHaveCount(2);
});

test('payments: record one against a booking not yet invoiced, from the Payments tab', async () => {
  const page = app();
  await page.goto('/finance/payments');
  await settled(page);
  await action(page, 'Record payment').click();
  const form = dialog(page, 'Record payment');
  await field(form, 'Booking').selectOption('BKG-0016');
  await field(form, 'Amount (₹)').fill('10000');
  await action(form, 'Record payment').click();
  await expect(page.locator('main')).toContainText('₹10,000 recorded');
  await expect(rows(page, 'Payments').first()).toContainText('₹10,000');
});

test('expenses: validation, add, filter and edit; accounts cannot delete', async () => {
  const page = app();
  await page.goto('/finance/expenses');
  await settled(page);
  await action(page, 'Add expense').click();
  const form = dialog(page, 'Add expense');
  await action(form, 'Add expense').click();
  await expectFieldError(form, 'Category', 'Category is required');
  await expectFieldError(form, 'Amount (₹)', 'Amount is required');
  await field(form, 'Category').selectOption('office');
  await field(form, 'Description').fill('Courier charges');
  await field(form, 'Amount (₹)').fill('12.5');
  await action(form, 'Add expense').click();
  await expectFieldError(form, 'Amount (₹)', /whole number of rupees/);
  await field(form, 'Amount (₹)').fill('1800');
  await action(form, 'Add expense').click();
  await expect(page.locator('main')).toContainText('recorded: ₹1,800');

  await chooseFilter(page, 'Category', 'Office');
  await expect(rows(page, 'Expenses')).toHaveCount(2);
  await fromMenu(page, 'Edit EXP-0017', 'Actions for EXP-0017');
  await field(dialog(page, 'Edit expense EXP-0017'), 'Amount (₹)').fill('1950');
  await action(dialog(page, 'Edit expense EXP-0017'), 'Save expense').click();
  await expect(page.locator('main')).toContainText('Expense EXP-0017 saved.');
  await expect(rows(page, 'Expenses').first()).toContainText('₹1,950');
  await openMenu(page, 'Actions for EXP-0017');
  await expect(page.getByRole('menuitem', { name: 'Edit EXP-0017' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Delete EXP-0017' })).toHaveCount(0);
});

test('GST rates: illustrative notice; only administrators edit', async () => {
  const page = app();
  await page.goto('/finance/gst-rates');
  await settled(page);
  await expect(page.locator('main')).toContainText('Illustrative rates');
  await expect(rows(page, 'GST rates')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Add rate', exact: true })).toHaveCount(0);

  await signInAs(page, USERS.admin, '/finance/gst-rates');
  await fromMenu(page, 'Edit Hatchback', 'Actions for Hatchback');
  const form = dialog(page, 'Edit rate: Hatchback');
  await field(form, 'GST (%)').fill('120');
  await action(form, 'Save rate').click();
  await expectFieldError(form, 'GST (%)', /percentage from 0 to 100/);
  await field(form, 'GST (%)').fill('18');
  await field(form, 'Notes').fill('Small car (illustrative, checked)');
  await action(form, 'Save rate').click();
  await expect(page.locator('main')).toContainText('Rate for Hatchback saved.');
});

test('administrators delete expenses', async () => {
  const page = app();
  await page.goto('/finance/expenses');
  await settled(page);
  await fromMenu(page, 'Delete EXP-0017', 'Actions for EXP-0017');
  await expect(page.locator('main')).toContainText('Expense EXP-0017 deleted.');
});

test('error and empty states', async () => {
  const page = app();
  await failRequests(page, '**/api/finance/invoices*');
  await page.goto('/finance/invoices');
  await expect(page.locator('body')).toContainText('Could not load this information');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.goto('/finance/expenses');
  await settled(page);
  await field(page, 'From').fill('2020-01-01');
  await field(page, 'To').fill('2020-01-31');
  await field(page, 'Search').fill('nothing-like-this'); // unpaid bills have no date, so they show under any dates
  await expect(page.locator('main')).toContainText('No expenses match these filters');
});

test('phone: bottom bar, filters in a sheet and row details', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/finance/expenses');
  await settled(page);
  await expect(page.getByRole('heading', { name: 'Expenses', level: 1 })).toBeVisible();
  await expect(page.locator('main table')).toHaveCount(0);
  const rows = page.locator('main [data-row]');
  const before = await rows.count();
  await page.getByRole('search').getByRole('button', { name: /filter/i }).click();
  await page.getByRole('dialog').getByLabel('Category').selectOption({ label: 'Rent' });
  await page.getByRole('dialog').getByRole('button', { name: 'Show expenses' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => rows.count()).toBeLessThan(before);
  await rows.first().getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toContainText('Patel Estates');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test('every Finance page fits a 375px screen', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/finance', '/finance/invoices', '/finance/invoices/new', '/finance/invoices/INV-0015', '/finance/payments', '/finance/expenses', '/finance/gst-rates']) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, `${path} at 375px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});
