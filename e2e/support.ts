import { expect, test, type Locator, type Page } from '@playwright/test';

/** Helpers shared by the browser tests. Sign-in uses the API directly; everything else goes through the UI. */

export const API = 'http://localhost:4100/api';
export const PASSWORD = 'Demo@123';

export const USERS = {
  admin: 'admin@demomotors.in',
  sales: 'priya.sharma@demomotors.in',
  inventory: 'amit.patil@demomotors.in',
  accounts: 'sneha.iyer@demomotors.in',
} as const;

/** Date on this machine, `days` from today, as YYYY-MM-DD (what date inputs take). */
export function isoPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
}

/** Signs in by storing a token from the API, then opens `path`. */
export async function signInAs(page: Page, email: string, path = '/dashboard'): Promise<void> {
  const res = await page.request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  expect(res.ok(), `sign in as ${email}`).toBeTruthy();
  const { data } = (await res.json()) as { data: { token: string } };
  await page.goto('/login');
  await page.evaluate((token) => localStorage.setItem('erp.authToken', token), data.token);
  await page.goto(path);
  await settled(page);
}

/** Confirms every confirmation box ("Delete this lead?" …) as soon as it appears. */
export async function acceptDialogs(page: Page): Promise<void> {
  const box = page.getByRole('alertdialog');
  await page.addLocatorHandler(box, async () => {
    await box.locator('[data-confirm]').click();
  });
}

/** An open form box (modal dialog) by its title. */
export function dialog(page: Page, title: string | RegExp): Locator {
  return page.getByRole('dialog', { name: title });
}

/** Types into a filter field and picks the matching option (filters take typed text, not a drop-down). */
export async function chooseFilter(scope: Page | Locator, label: string, option: string): Promise<void> {
  const page = 'mainFrame' in scope ? scope : scope.page();
  const input = scope.getByRole('combobox', { name: label, exact: true });
  if (/^All /.test(option)) {
    // The "everything" choice is the placeholder: clearing the text picks it.
    await input.fill('');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    return;
  }
  await input.fill(option);
  await page.getByRole('listbox', { name: label, exact: true }).getByRole('option', { name: option, exact: true }).click();
  await expect(input).toHaveValue(option);
}

/** Waits until nothing on the page is loading. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Loading');
}

/** A Card by its exact title. */
export function card(scope: Page | Locator, title: string): Locator {
  const page = 'mainFrame' in scope ? scope : scope.page();
  return scope.locator('section', { has: page.locator(`xpath=./header//h2[normalize-space(.)=${JSON.stringify(title)}]`) });
}

/** The rows of a table or a row list, by its caption or by the title of its card. */
export function rows(scope: Page | Locator, title: string): Locator {
  const page = 'mainFrame' in scope ? scope : scope.page();
  const captioned = scope.locator('table', { has: page.locator(`xpath=./caption[normalize-space(.)=${JSON.stringify(title)}]`) });
  return card(scope, title).locator('tbody tr, [data-row]').or(captioned.locator('tbody tr'));
}

/** Opens a "⋯" menu: the page's own ("More actions for …"), or the one whose button name matches. */
export async function openMenu(scope: Page | Locator, name: string | RegExp = /^More actions for /): Promise<void> {
  await scope.getByRole('button', { name, exact: typeof name === 'string' }).click();
}

/** Picks an action from a "⋯" menu. */
export async function fromMenu(scope: Page | Locator, item: string, name?: string | RegExp): Promise<void> {
  const page = 'mainFrame' in scope ? scope : scope.page();
  await openMenu(scope, name);
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A form control by its exact label. Required fields show " *" after the label, which is allowed. */
export function field(scope: Page | Locator, label: string): Locator {
  return scope.getByLabel(new RegExp(`^${escapeRegExp(label)}( \\*)?$`));
}

/** The table row whose first cell starts with this text (row text has no spaces between cells, so match a cell). */
export function rowStartingWith(scope: Page | Locator, title: string, text: string): Locator {
  const page = 'mainFrame' in scope ? scope : scope.page();
  return rows(scope, title).filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${escapeRegExp(text)}`) }) });
}

export function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

/** Expects the message shown under a field (its accessible description). */
export async function expectFieldError(scope: Page | Locator, label: string, message: string | RegExp): Promise<void> {
  await expect(field(scope, label)).toHaveAccessibleDescription(message);
}

/** A metric card on the dashboard or an overview page. */
export function metric(page: Page, label: string): Locator {
  return page.locator('section[aria-label="Key metrics"] > *').filter({ hasText: new RegExp(`^${label}`) });
}

export async function metricLabels(page: Page): Promise<string[]> {
  return page
    .locator('section[aria-label="Key metrics"] > *')
    .evaluateAll((cards) => cards.map((c) => (c as HTMLElement).innerText.split('\n')[0] ?? ''));
}

/** Fails if the page scrolls sideways. */
export async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} overflows sideways`).toBeLessThanOrEqual(0);
}

/** Makes every request matching `pattern` fail as if the API were unreachable. */
export async function failRequests(page: Page, pattern: string): Promise<void> {
  await page.route(pattern, (route) => route.abort('connectionrefused'));
}

/**
 * One page shared by every test in a file, in order: the tests are steps of one story (create, then edit, …).
 * A failing step stops the file (serial mode) and attaches a full-page screenshot.
 */
export function sharedPage(): () => Page {
  let page: Page | undefined;
  test.describe.configure({ mode: 'serial' });
  test.beforeAll(async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? null });
    page = await context.newPage();
    await acceptDialogs(page);
  });
  test.afterEach(async ({}, info) => {
    if (page && info.status !== info.expectedStatus) {
      await info.attach('screenshot', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    }
  });
  test.afterAll(async () => {
    await page?.context().close();
  });
  return () => {
    if (!page) throw new Error('The shared page is not open yet');
    return page;
  };
}

/** Top bar sections, in order. */
export async function navItems(page: Page): Promise<string[]> {
  return page.locator('#app-nav a').evaluateAll((links) => links.map((a) => (a as HTMLElement).innerText.trim()));
}

/** The first button or link with exactly this text. */
export function action(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true }).or(scope.getByRole('link', { name, exact: true })).first();
}

/** Waits until a select has loaded more than its placeholder option. */
export async function expectOptionsLoaded(select: Locator): Promise<void> {
  await expect.poll(() => select.locator('option').count()).toBeGreaterThan(1);
}
