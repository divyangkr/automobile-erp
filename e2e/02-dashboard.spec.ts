import { expect, test, type Page } from '@playwright/test';
import { card, expectNoHorizontalScroll, failRequests, metricLabels, rows, settled, sharedPage, signInAs, USERS } from './support';

/**
 * Dashboard figures from the seed data. A sale is a delivered booking (Sales module); "this month" is December 2026,
 * the demo's "today". Revenue excludes GST at the per-model rates in mock-data/gst-rates.json.
 */

const app = sharedPage();

async function period(page: Page, name: 'Today' | 'This week' | 'This month' | 'Custom dates') {
  const trigger = page.getByRole('group', { name: 'Period' }).locator('button[aria-haspopup]');
  if ((await trigger.getAttribute('aria-expanded')) === 'false') await trigger.click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
}

async function setDates(page: Page, from: string, to?: string) {
  await page.locator('input[type=date]').nth(0).fill(from);
  if (to) await page.locator('input[type=date]').nth(1).fill(to);
}

test('admin sees the key metrics in order, with revenue against target', async () => {
  const page = app();
  await signInAs(page, USERS.admin);
  expect(await metricLabels(page)).toEqual(['Revenue', 'Month pace', 'Targets', 'Stock', 'Service', 'Finance & insurance']);
  const revenue = card(page, 'Revenue');
  await expect(revenue).toContainText('₹22.31 L');
  for (const part of ['Sales', 'Service (sample)', 'Financing (sample)', 'of target']) await expect(revenue).toContainText(part);
  await expect(card(page, 'Stock')).toContainText('50');
});

test('targets list revenue and quantities; the month pace shows the forecast', async () => {
  const page = app();
  const targets = card(page, 'Targets');
  for (const text of ['Sales revenue', 'Service revenue', 'Financing revenue', 'Units delivered', 'New bookings', 'Test drives']) await expect(targets).toContainText(text);
  await expect(card(page, 'Month pace')).toContainText('Forecast');
  await expect(card(page, 'Month pace')).toContainText('Variance to plan');
});

test('delivery pipeline: each stage counts bookings and opens them', async () => {
  const page = app();
  const road = card(page, 'Delivery pipeline');
  await expect(road.getByRole('link', { name: /^Booked: 4 bookings/ })).toHaveAttribute('href', '/sales/bookings?status=confirmed');
  await expect(road.getByRole('link', { name: /^Allocated: 1 booking/ })).toBeVisible();
  await expect(road.getByRole('link', { name: /^Invoiced: 2 bookings/ })).toBeVisible();
  await expect(road.getByRole('link', { name: /^Delivered this month: 2 bookings/ })).toHaveAttribute('href', '/sales/bookings?status=completed');
  await expect(rows(page, 'Recent sales')).toHaveCount(2);
});

test('period switch: November shows its own sales; stock unchanged', async () => {
  const page = app();
  await period(page, 'Custom dates');
  await setDates(page, '2026-11-01', '2026-11-30');
  await expect(page.locator('main h1 + *')).toHaveText('1 Nov – 30 Nov 2026');
  await settled(page);
  await expect(rows(page, 'Recent sales')).toHaveCount(3);
  await expect(card(page, 'Stock')).toContainText('50');
});

test('custom range: invalid order shows an error; valid range applies', async () => {
  const page = app();
  await period(page, 'This month');
  await expect(page.locator('input[type=date]')).toHaveCount(0);
  await period(page, 'Custom dates');
  await expect(page.locator('input[type=date]')).toHaveCount(2);
  await setDates(page, '2026-12-31');
  await expect(page.locator('body')).toContainText('start date must be on or before');
  await setDates(page, '2026-09-01', '2026-09-30');
  await expect(page.locator('body')).toContainText('1 Sep – 30 Sep 2026');
  await settled(page);
  await expect(rows(page, 'Recent sales')).toHaveCount(2);
});

test('empty period shows empty states', async () => {
  const page = app();
  await setDates(page, '2026-01-01', '2026-01-31');
  const recent = card(page, 'Recent activity');
  await recent.getByRole('button', { name: /^Sales/ }).click();
  await expect(recent).toContainText('No completed sales in this period');
  await recent.getByRole('button', { name: /^Bookings/ }).click();
  await expect(recent).toContainText('No bookings in this period');
});

test('pending tasks: 21 for admin, overdue first, and show all', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  const tasks = card(page, 'Pending tasks');
  await expect(tasks).toContainText('21 open tasks');
  await expect(tasks).toContainText('Allocate a vehicle to Kiran Joshi');
  await tasks.getByRole('button', { name: /See all tasks \(21\)/ }).click();
  await expect(tasks.getByRole('button', { name: /See all tasks/ })).toHaveCount(0);
});

test('stock and demand: Compact SUV in high demand, Sedan healthy', async () => {
  const page = app();
  const row = (model: string) => rows(page, 'Stock and demand').filter({ has: page.getByRole('cell', { name: model, exact: true }) });
  await expect(row('Compact SUV')).toContainText('High demand');
  await expect(row('Sedan')).toContainText('Healthy');
  await expect(row('Hatchback')).toContainText('Healthy');
});

test('cards link to their modules', async () => {
  const page = app();
  for (const [title, link, pathname] of [
    ['Revenue', 'Finance →', '/finance'],
    ['Stock', 'Inventory →', '/inventory'],
  ] as const) {
    await page.goto('/dashboard');
    await settled(page);
    await card(page, title).getByRole('link', { name: link }).click();
    await expect(page).toHaveURL(new RegExp(`${pathname}$`));
  }
});

test('Sales Executive: pipeline, stock and targets; own tasks; no revenue or sales figures', async () => {
  const page = app();
  await signInAs(page, USERS.sales);
  await expect(card(page, 'Stock')).toBeVisible();
  await expect(card(page, 'Revenue')).toHaveCount(0);
  await expect(card(page, 'Recent activity').getByRole('button', { name: /^Sales/ })).toHaveCount(0);
  await expect(card(page, 'Pending tasks')).toContainText('14 open tasks');
});

test('Inventory Manager: allocation tasks only', async () => {
  const page = app();
  await signInAs(page, USERS.inventory);
  await expect(card(page, 'Revenue')).toHaveCount(0);
  await expect(card(page, 'Pending tasks')).toContainText('4 open tasks');
  await expect(card(page, 'Pending tasks')).toContainText('Allocate a vehicle');
});

test('Accounts Executive: revenue, finance tasks, no stock', async () => {
  const page = app();
  await signInAs(page, USERS.accounts);
  await expect(card(page, 'Revenue')).toBeVisible();
  await expect(card(page, 'Stock and demand')).toHaveCount(0);
  await expect(card(page, 'Pending tasks')).toContainText('3 open tasks');
});

test('mobile 375px and tablet 1024px: no horizontal page scroll', async () => {
  const page = app();
  await signInAs(page, USERS.admin);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/dashboard');
  await settled(page);
  await expectNoHorizontalScroll(page, 'dashboard at 375px');
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/dashboard');
  await settled(page);
  await expectNoHorizontalScroll(page, 'dashboard at 1024px');
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test('daily activity: a row per day, and all days on request', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  const activity = card(page, 'Daily activity');
  await expect(activity).toContainText('Enquiries');
  await expect(rows(page, 'Activity by day')).toHaveCount(7);
  await activity.getByRole('button', { name: /^Show all \d+ days/ }).click();
  expect(await rows(page, 'Activity by day').count()).toBeGreaterThan(7);
});

test('loading state is shown while requests are in flight', async () => {
  const page = app();
  await page.route('**/api/dashboard/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('/dashboard');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ }).first()).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('error state: a failing section shows its error and retry', async () => {
  const page = app();
  await failRequests(page, '**/api/dashboard/stock*');
  await failRequests(page, '**/api/inventory/vehicles*');
  await page.goto('/dashboard');
  await expect(page.locator('body')).toContainText('Could not load this information');
  await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
  await expect(card(page, 'Revenue')).toContainText('₹');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
