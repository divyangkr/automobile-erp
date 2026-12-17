import { expect, test, type Page } from '@playwright/test';
import { card, expectNoHorizontalScroll, failRequests, metric, metricLabels, rows, settled, sharedPage, signInAs, USERS } from './support';

/**
 * Dashboard figures from the seed data. A sale is a delivered booking (Sales module); "this month" is December 2026,
 * the demo's "today". Revenue excludes GST at the per-model rates in mock-data/gst-rates.json.
 */

const app = sharedPage();

/** The big number on a metric card (its second line). */
async function metricValue(page: Page, label: string): Promise<string> {
  // The second paragraph: the first holds the label and its department.
  return (await metric(page, label).locator('p').nth(1).innerText()).trim();
}

async function period(page: Page, name: 'Today' | 'This week' | 'This month' | 'Custom dates') {
  const trigger = page.getByRole('group', { name: 'Period' }).locator('button[aria-haspopup]');
  if ((await trigger.getAttribute('aria-expanded')) === 'false') await trigger.click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
}

async function setDates(page: Page, from: string, to?: string) {
  await page.locator('input[type=date]').nth(0).fill(from);
  if (to) await page.locator('input[type=date]').nth(1).fill(to);
}

test('admin sees all four metrics in the required order', async () => {
  const page = app();
  await signInAs(page, USERS.admin);
  expect(await metricLabels(page)).toEqual(['Total revenue', 'Vehicles in stock', 'Units sold', 'Active leads']);
  await expect(metric(page, 'Vehicles in stock')).toContainText('10');
  await expect(metric(page, 'Active leads')).toContainText('9');
});

test('each metric shows its department, and targets show revenue and quantities against target', async () => {
  const page = app();
  await expect(page.getByRole('list', { name: 'Department colours' })).toContainText('Finance');
  await expect(metric(page, 'Total revenue')).toContainText('Finance');
  await expect(metric(page, 'Vehicles in stock')).toContainText('Inventory');
  const targets = card(page, 'Targets');
  for (const text of ['Sales revenue', 'Service revenue', 'Financing revenue', 'Units delivered', 'Job cards', 'Test drives']) await expect(targets).toContainText(text);
});

test('this month (Dec 2026): 2 sales; revenue adds the sample service and financing figures', async () => {
  const page = app();
  await expect(metric(page, 'Total revenue')).toContainText('₹22.31 L');
  await expect(metric(page, 'Total revenue')).toContainText('% of target');
  expect(await metricValue(page, 'Units sold')).toBe('2');
  await expect(rows(page, 'Recent activity')).toHaveCount(2); // the Sales tab
});

test('period switch: November updates sales; stock and active leads unchanged', async () => {
  const page = app();
  await period(page, 'Custom dates');
  await setDates(page, '2026-11-01', '2026-11-30');
  await expect(page.locator('main h1 + *')).toHaveText('1 Nov – 30 Nov 2026');
  await settled(page);
  expect(await metricValue(page, 'Units sold')).toBe('3');
  await expect(metric(page, 'Vehicles in stock')).toContainText('10');
  await expect(metric(page, 'Active leads')).toContainText('9 new');
  await card(page, 'Recent activity').getByRole('button', { name: 'Bookings 7', exact: true }).click();
  await expect(rows(page, 'Recent activity').first()).toBeVisible();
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
  expect(await metricValue(page, 'Units sold')).toBe('2');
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

test('pending tasks: 21 for admin, sorted, with overdue badges and show all', async () => {
  const page = app();
  const tasks = card(page, 'Pending tasks');
  await expect(tasks).toContainText('21 open');
  await expect(tasks).toContainText('Overdue');
  await expect(tasks.locator('li').first()).toContainText('Overdue'); // overdue first
  await tasks.getByRole('button', { name: /See all tasks \(21\)/ }).click();
  await expect(tasks.locator('li')).toHaveCount(21);
});

test('stock indicators: Compact SUV low + high demand, Sedan healthy', async () => {
  const page = app();
  // Match the first cell exactly, so "Sedan" is not confused with another model.
  const row = (model: string) =>
    rows(page, 'Stock and demand').filter({ has: page.getByRole('cell', { name: model, exact: true }) });
  await expect(row('Compact SUV')).toContainText('Low stock');
  await expect(row('Compact SUV')).toContainText('High demand');
  await expect(row('Sedan')).toContainText('Healthy');
  await expect(row('Hatchback')).toContainText('Low stock');
  await expect(row('Hatchback')).not.toContainText('High demand');
});

test('metric cards navigate to their modules', async () => {
  const page = app();
  for (const [label, pathname] of [
    ['Total revenue', '/finance'],
    ['Vehicles in stock', '/inventory'],
    ['Units sold', '/sales'],
    ['Active leads', '/crm'],
  ] as const) {
    await page.goto('/dashboard');
    await settled(page);
    await metric(page, label).click(); // the whole card is the link
    await expect(page).toHaveURL(new RegExp(`${pathname}$`));
  }
});

test('Sales Executive: stock + leads cards, bookings, own tasks; no sales figures', async () => {
  const page = app();
  await signInAs(page, USERS.sales);
  expect(await metricLabels(page)).toEqual(['Vehicles in stock', 'Active leads']);
  // Recent activity shows bookings only: no Sales tab.
  await expect(card(page, 'Recent activity')).toContainText('Bookings');
  await expect(card(page, 'Recent activity').getByRole('button', { name: /^Sales/ })).toHaveCount(0);
  await expect(card(page, 'Pending tasks')).toContainText('14 open');
});

test('Inventory Manager: stock card, allocation tasks only', async () => {
  const page = app();
  await signInAs(page, USERS.inventory);
  expect(await metricLabels(page)).toEqual(['Vehicles in stock']);
  await expect(card(page, 'Pending tasks')).toContainText('4 open');
  await expect(card(page, 'Pending tasks')).toContainText('Allocate a vehicle');
});

test('Accounts Executive: revenue + sales cards, finance tasks, no stock', async () => {
  const page = app();
  await signInAs(page, USERS.accounts);
  expect(await metricLabels(page)).toEqual(['Total revenue', 'Units sold']);
  await expect(page.locator('body')).not.toContainText('Stock and demand');
  await expect(card(page, 'Pending tasks')).toContainText('3 open');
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

test('graphics: stock, road to delivery, daily strip, task ring and the needs-attention menu', async () => {
  const page = app();
  await signInAs(page, USERS.admin);
  await expect(metric(page, 'Vehicles in stock')).toContainText('ready');
  await expect(metric(page, 'Vehicles in stock')).toContainText('in transit');
  const activity = card(page, 'Daily activity');
  await expect(activity).toContainText('Enquiries');
  await expect(activity.locator('table tbody tr').first()).toBeAttached();

  const road = card(page, 'Delivery pipeline');
  await expect(road).toContainText('Vehicle allocated');
  await road.locator('a[href="/sales/bookings/BKG-0016"]').hover();
  await expect(road.getByRole('tooltip')).toContainText('Allocate a vehicle');
  await expect(card(page, 'Pending tasks').getByRole('img', { name: /open tasks overdue/ })).toBeVisible();

  const trigger = page.locator('button[aria-controls="attention-menu"]');
  await expect(trigger).toContainText('Needs attention');
  await trigger.click();
  const menu = page.locator('#attention-menu');
  await expect(menu.locator('li').first()).toContainText(/Waiting|Due today/);
  expect(await menu.locator('li').count()).toBeLessThanOrEqual(5);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('loading state is shown while requests are in flight', async () => {
  const page = app();
  await page.route('**/api/dashboard/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('/dashboard');
  await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('error state: a failing section shows its error and retry', async () => {
  const page = app();
  await failRequests(page, '**/api/dashboard/stock*');
  await failRequests(page, '**/api/inventory/vehicles*');
  await page.goto('/dashboard');
  await expect(page.locator('body')).toContainText('Could not load this information');
  await expect(metric(page, 'Vehicles in stock')).toContainText('Try again');
  await expect(metric(page, 'Total revenue')).toContainText('₹');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
