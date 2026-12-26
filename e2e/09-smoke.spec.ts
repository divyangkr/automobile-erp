import { expect, test, type Page } from '@playwright/test';
import { settled, signInAs, USERS } from './support';

/**
 * Smoke test: every page, for every role. A page either works or says "Access restricted"; it never crashes, logs a
 * console error, shows a load error, or asks the API for something the role may not have (403) or that fails (5xx).
 */

const PAGES = [
  '/dashboard',
  '/crm', '/crm/leads', '/crm/leads/new', '/crm/leads/LEAD-0001', '/crm/customers', '/crm/customers/CUS-0001', '/crm/follow-ups', '/crm/test-drives', '/crm/pipeline', '/crm/whatsapp', '/crm/founder-notes',
  '/sales', '/sales/quotations', '/sales/quotations/new', '/sales/quotations/QTN-0001', '/sales/bookings', '/sales/bookings/BKG-0013', '/sales/deliveries',
  '/rto', '/rto/new', '/rto/REG-0001',
  '/inventory', '/inventory/catalogue', '/inventory/catalogue/new', '/inventory/catalogue/VAR-0001', '/inventory/stock', '/inventory/stock/new',
  '/inventory/stock/VEH-0013', '/inventory/receiving',
  '/inventory/procurement', '/inventory/procurement/new', '/inventory/procurement/PO-0001',
  '/finance', '/finance/invoices', '/finance/invoices/new', '/finance/invoices/INV-0013', '/finance/payments', '/finance/expenses', '/finance/forecast', '/finance/gst-rates',
  '/employees', '/employees/new', '/employees/EMP-0002', '/employees/attendance', '/employees/departments',
  '/admin/users',
];

async function problemsOn(page: Page, path: string): Promise<string[]> {
  const problems: string[] = [];
  const onResponse = (response: { url(): string; status(): number; request(): { method(): string } }) => {
    if (response.url().includes('/api/') && response.status() >= 400) problems.push(`${response.request().method()} ${new URL(response.url()).pathname} → ${response.status()}`);
  };
  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(`console: ${message.text().slice(0, 160)}`);
  };
  const onError = (error: Error) => problems.push(`page error: ${error.message.slice(0, 160)}`);
  page.on('response', onResponse);
  page.on('console', onConsole);
  page.on('pageerror', onError);
  await page.goto(path);
  await settled(page);
  const body = await page.locator('body').innerText();
  if (/Could not load|Something went wrong/i.test(body)) problems.push('shows a load error');
  page.off('response', onResponse);
  page.off('console', onConsole);
  page.off('pageerror', onError);
  return problems.map((p) => `${path}: ${p}`);
}

for (const [role, email] of Object.entries(USERS)) {
  test(`every page works or is restricted for ${role}`, async ({ page }) => {
    test.setTimeout(120_000);
    await signInAs(page, email);
    const problems: string[] = [];
    for (const path of PAGES) problems.push(...(await problemsOn(page, path)));
    expect(problems).toEqual([]);
  });
}

test('a missing record shows "not found" on every detail page, without errors', async ({ page }) => {
  await signInAs(page, USERS.admin);
  const missing = [
    '/crm/leads/LEAD-9999', '/crm/customers/CUS-9999', '/sales/quotations/QTN-9999', '/sales/bookings/BKG-9999',
    '/inventory/catalogue/VAR-9999', '/inventory/stock/VEH-9999', '/inventory/procurement/PO-9999', '/rto/REG-9999', '/finance/invoices/INV-9999', '/employees/EMP-9999',
  ];
  const problems: string[] = [];
  for (const path of missing) {
    const found = (await problemsOn(page, path)).filter((p) => !/→ 404$/.test(p) && !/console: .*404/.test(p));
    problems.push(...found);
    if (!/not found/i.test(await page.locator('main').innerText())) problems.push(`${path}: no "not found" message`);
  }
  expect(problems).toEqual([]);
});
