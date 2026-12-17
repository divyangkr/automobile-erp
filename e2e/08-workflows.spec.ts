import { expect, test } from '@playwright/test';
import { card, metric, settled, sharedPage, signInAs, USERS } from './support';

/**
 * Phase 5 workflows in the browser: one booking seen from Sales, Finance, Inventory and CRM shows the same facts, and
 * each page links to the others. The detailed workflow rules are tested through the API (workflows.e2e.spec.ts).
 */

const app = sharedPage();
const outstanding = async (scope: ReturnType<typeof card>) => /Outstanding\s*(₹[\d,]+)/.exec(await scope.innerText())?.[1];
/** The invoice's Payments card shows the balance as "₹x outstanding". */
const stillDue = async (scope: ReturnType<typeof card>) => /(₹[\d,]+)\s*outstanding/.exec(await scope.innerText())?.[1];
let sales: string | undefined;

test('Sales: the booking shows its account and links to its invoice', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/sales/bookings/BKG-0013');
  await expect(page.locator('h1')).toHaveText('Booking BK/26-27/0013');
  sales = await outstanding(card(page, 'Account'));
  expect(sales).toMatch(/^₹/);
  await page.getByRole('link', { name: 'Invoice INV/26-27/0013' }).click();
  await expect(page).toHaveURL(/\/finance\/invoices\/INV-0013$/);
});

test('Finance: the invoice shows the same balance and links to the vehicle', async () => {
  const page = app();
  await settled(page);
  expect(await stillDue(card(page, 'Payments'))).toBe(sales);
  await page.locator('main a[href="/inventory/stock/VEH-0013"]').first().click();
  await expect(page).toHaveURL(/\/inventory\/stock\/VEH-0013$/);
});

test('Inventory: the vehicle is reserved for the booking and its customer', async () => {
  const page = app();
  await settled(page);
  const booking = card(page, 'Booking');
  await expect(booking).toContainText('BK/26-27/0013');
  await expect(booking).toContainText('Anil Mehta');
  await booking.getByRole('link', { name: 'BK/26-27/0013' }).click();
  await expect(page).toHaveURL(/\/sales\/bookings\/BKG-0013$/);
  await page.locator('main a[href="/crm/customers/CUS-0001"]').first().click();
  await expect(page).toHaveURL(/\/crm\/customers\/CUS-0001$/);
});

test('CRM: the customer profile lists the booking and its enquiry history', async () => {
  const page = app();
  await settled(page);
  await expect(card(page, 'Bookings and purchases')).toContainText('BK/26-27/0013');
  await expect(card(page, 'Activity').getByRole('list', { name: 'History' })).toContainText('Booked');
});

test('Dashboard: active leads show the follow-ups still to do', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  await expect(metric(page, 'Active leads')).toContainText(/\d+ overdue/);
});

test('roles: Accounts opens the invoice but not the Inventory vehicle page', async () => {
  const page = app();
  await signInAs(page, USERS.accounts, '/finance/invoices/INV-0013');
  await expect(card(page, 'Payments')).toBeVisible();
  await page.goto('/inventory/stock/VEH-0013');
  await expect(page.locator('body')).toContainText('Access restricted');
});
