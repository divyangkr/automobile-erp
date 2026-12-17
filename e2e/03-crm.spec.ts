import { expect, test, type Page } from '@playwright/test';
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
  settled,
  sharedPage,
  signInAs,
  USERS,
} from './support';

/** CRM: leads, conversion, customers, follow-ups, test drives and roles. One story, in order. */

const app = sharedPage();
let newLeadPath = '/crm/leads/LEAD-0012';

/** The lists of a lead's or customer's Activity card. */
const planned = (page: Page) => card(page, 'Activity').getByRole('list', { name: 'Planned' }).locator('li');
const history = (page: Page) => card(page, 'Activity').getByRole('list', { name: 'History' }).locator('li');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

test('overview: counts, pipeline, due follow-ups, upcoming test drives', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/crm');
  for (const text of ['Active leads', '7 new enquiries this month', '2 overdue', '2 today', '5 later', 'Lead pipeline', 'Test drives']) {
    await expect(page.locator('main')).toContainText(text);
  }
  const stages = await page
    .locator('a[href^="/crm/leads?status="]:not([href$="=active"])')
    .evaluateAll((links) => links.map((a) => (a as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
  expect(stages).toEqual(['New 3', 'Contacted 3', 'Interested 3', 'Converted 6', 'Lost 2']);
  await expect(card(page, 'Lead pipeline').locator('ol > li')).toHaveCount(4); // enquiries, contacted, interested, converted
  await expect(card(page, 'Follow-ups due').locator('li')).toHaveCount(4);
  await expect(card(page, 'Test drives to do')).toContainText('Harish Menon');
});

test('pipeline stage opens the filtered leads list', async () => {
  const page = app();
  await page.locator('a[href="/crm/leads?status=interested"]').click();
  await expect(page).toHaveURL(/\/crm\/leads\?status=interested/);
  await settled(page);
  await expect(rows(page, 'Leads')).toHaveCount(3);
  for (const row of await rows(page, 'Leads').all()) await expect(row).toContainText('Interested');
});

test('leads search and filters (name, phone digits, unassigned, source)', async () => {
  const page = app();
  const leads = rows(page, 'Leads');
  await action(page, 'Clear filters').click();
  await expect(leads).toHaveCount(17);
  await field(page, 'Search').fill('rahul');
  await expect(leads).toHaveCount(1);
  await expect(leads.first()).toContainText('Rahul Kadam');
  await field(page, 'Search').fill('501027');
  await expect(leads).toHaveCount(1);
  await expect(leads.first()).toContainText('Swati Gokhale');
  await field(page, 'Search').fill('');
  await chooseFilter(page, 'Assigned to', 'Unassigned');
  await expect(leads).toHaveCount(1);
  await expect(leads.first()).toContainText('Unassigned');
  await chooseFilter(page, 'Assigned to', 'All executives');
  await chooseFilter(page, 'Source', 'Website');
  await expect(leads).toHaveCount(4);
  await field(page, 'Search').fill('nobody-like-this');
  await expect(page.locator('main')).toContainText('No leads match these filters');
  await action(page, 'Clear filters').click();
  await expect(leads).toHaveCount(17);
});

test('new lead: opens in a box over the list; client and API validation shown on fields', async () => {
  const page = app();
  await action(page, 'New lead').click();
  const form = dialog(page, 'New lead');
  await expect(form).toBeVisible();
  await expect(page).toHaveURL(/\/crm\/leads$/);
  await action(form, 'Create lead').click();
  await expectFieldError(form, 'Full name', 'Full name is required');
  await field(form, 'Full name').fill('Test Buyer');
  await action(form, 'Create lead').click();
  await expectFieldError(form, 'Phone', /Enter a phone number|Phone or email is required/);
  await field(form, 'Phone').fill('12345');
  await action(form, 'Create lead').click();
  await expectFieldError(form, 'Phone', /10-digit/);
});

test('new lead: create with first follow-up, opens lead page', async () => {
  const page = app();
  const form = dialog(page, 'New lead');
  await field(form, 'Phone').fill('9123456780');
  await field(form, 'Vehicle of interest').fill('Compact SUV ZX AT');
  await field(form, 'Source').selectOption('referral');
  await field(form, 'Assigned to').selectOption('EMP-0002');
  await field(form, 'Next follow-up').fill(isoPlus(2));
  await action(form, 'Create lead').click();
  await expect(page).toHaveURL(/\/crm\/leads\/LEAD-\d+$/);
  newLeadPath = new URL(page.url()).pathname;
  await settled(page);
  for (const text of ['Test Buyer', 'New', 'Referral', 'Priya Sharma']) await expect(page.locator('main')).toContainText(text);
  await expect(planned(page)).toHaveCount(1);
  await expect(planned(page).first()).toContainText('First follow-up');
});

test('lead: edit saves changes', async () => {
  const page = app();
  await action(page, 'Edit').click();
  const form = dialog(page, 'Edit lead');
  await field(form, 'Notes').fill('Wants a test drive this weekend');
  await action(form, 'Save changes').click();
  await expect(form).toHaveCount(0);
  await expect(page.locator('main')).toContainText('Lead saved.');
  await expect(page.locator('main')).toContainText('Wants a test drive this weekend');
});

test('lead: schedule a test drive; slot clash shown on the time field', async () => {
  const page = app();
  const drives = card(page, 'Activity');
  const form = dialog(page, 'Schedule a test drive');
  await action(drives, 'Schedule test drive').click();
  await expectOptionsLoaded(field(form, 'Vehicle'));
  const vehicle = (await field(form, 'Vehicle').locator('option').nth(1).getAttribute('value')) ?? '';
  const schedule = async () => {
    await field(form, 'Vehicle').selectOption(vehicle);
    await field(form, 'Date').fill(isoPlus(3));
    await field(form, 'Time').fill('16:30');
    await action(form, 'Schedule').click();
  };
  await schedule();
  await expect(page.locator('main')).toContainText('Test drive scheduled.');
  await expect(planned(page)).toHaveCount(2); // with the follow-up
  await expect(planned(page).last()).toContainText('4:30 pm');
  // Same vehicle, same slot again: rejected on the time field.
  await action(drives, 'Schedule test drive').click();
  await expectOptionsLoaded(field(form, 'Vehicle'));
  await schedule();
  await expectFieldError(form, 'Time', /already has a test drive/);
  await action(form, 'Cancel').click();
  await expect(form).toHaveCount(0);
});

test('lead: completing a follow-up records the outcome and moves New → Contacted', async () => {
  const page = app();
  await action(card(page, 'Activity'), 'Complete').click();
  const form = dialog(page, /^Complete follow-up with/);
  await action(form, 'Mark completed').click();
  await expectFieldError(form, 'Outcome', 'Outcome is required');
  await field(form, 'Outcome').fill('Shared on-road price; wants weekend test drive');
  await field(form, 'Next follow-up (optional)').fill(isoPlus(5));
  await action(form, 'Mark completed').click();
  await expect(page.locator('main')).toContainText('completed and the next one scheduled');
  await expect(planned(page)).toHaveCount(2);
  await expect(history(page).first()).toContainText('Shared on-road price');
  await expect(page.locator('h1 + span')).toHaveText('Contacted');
});

test('convert: creates a customer, keeps history, no duplicate on retry', async () => {
  const page = app();
  await action(page, 'Convert to customer').click();
  await expect(page.locator('main')).toContainText('New customer Test Buyer');
  await expect(page.locator('h1 + span')).toHaveText('Converted');
  for (const name of ['Convert to customer', 'Mark lost', 'Schedule follow-up', 'Schedule test drive']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await expect(history(page).first()).toContainText('Became a customer');
  await expect(page.locator('main')).toContainText('New follow-ups and test drives are planned there');

  await action(page, 'Open customer profile →').click();
  await expect(page).toHaveURL(/\/crm\/customers\/CUS-/);
  await settled(page);
  await expect(planned(page)).toHaveCount(2); // the next follow-up and the test drive
  await expect(history(page)).toHaveCount(3); // converted, the completed follow-up, the enquiry
  await expect(history(page).first()).toContainText('Became a customer');
  await expect(history(page).last()).toContainText('Enquiry: Compact SUV ZX AT');
  await expect(page.locator('main')).toContainText('No bookings yet');
  const now = new Date();
  await expect(page.locator('main')).toContainText(`${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`);
});

test('customer: duplicate phone rejected on the phone field', async () => {
  const page = app();
  await page.goto('/crm/customers');
  await settled(page);
  await expect(rows(page, 'Customers')).toHaveCount(20);
  await action(page, 'Add customer').click();
  const form = dialog(page, 'New customer');
  await field(form, 'Full name').fill('Duplicate Person');
  await field(form, 'Phone').fill('9123456780');
  await action(form, 'Add customer').click();
  await expectFieldError(form, 'Phone', /belongs to Test Buyer/);
  await field(form, 'Phone').fill('9123456781');
  await action(form, 'Add customer').click();
  await expect(page.locator('main')).toContainText('Duplicate Person added as');
  await field(page, 'Search').fill('duplicate');
  await expect(rows(page, 'Customers')).toHaveCount(1);
});

test('customer: edit profile; delete blocked while enquiries exist', async () => {
  const page = app();
  await page.goto('/crm/customers/CUS-0005');
  await settled(page);
  await action(page, 'Edit').click();
  await field(dialog(page, 'Edit profile'), 'City').fill('Pune');
  await action(dialog(page, 'Edit profile'), 'Save changes').click();
  await expect(page.locator('main')).toContainText('Profile saved.');
  await fromMenu(page, 'Delete');
  await expect(page.locator('[role=alert]').first()).not.toBeEmpty();
  await expect(page).toHaveURL(/\/crm\/customers\/CUS-0005$/);
});

test('follow-ups page: tabs, schedule with lead/customer picker, cancel', async () => {
  const page = app();
  await page.goto('/crm/follow-ups');
  await settled(page);
  const tab = (name: string) => page.locator('button[aria-pressed]', { hasText: new RegExp(`^${name} `) });
  await expect(rows(page, 'Follow-ups')).toHaveCount(2);
  await tab('Due today').click();
  await expect(rows(page, 'Follow-ups')).toHaveCount(2);
  await tab('Upcoming').click();
  await settled(page);
  const before = await rows(page, 'Follow-ups').count();
  await action(page, 'Schedule follow-up').click();
  const form = dialog(page, 'Schedule a follow-up');
  await expect.poll(() => field(form, 'Lead or customer').locator('option').count()).toBeGreaterThan(2);
  await action(form, 'Schedule').click();
  await expectFieldError(form, 'Lead or customer', 'Lead or customer is required');
  await field(form, 'Lead or customer').selectOption('lead:LEAD-0017');
  await field(form, 'Due on').fill(isoPlus(4));
  await field(form, 'Purpose').fill('Introduce finance options');
  await action(form, 'Schedule').click();
  await expect(rows(page, 'Follow-ups')).toHaveCount(before + 1);
  await rows(page, 'Follow-ups').filter({ hasText: 'Introduce finance options' }).getByRole('button', { name: /^More for / }).click();
  await page.getByRole('menuitem', { name: 'Cancel follow-up' }).click();
  await expect(page.locator('main')).toContainText('Follow-up with Swati Gokhale cancelled.');
});

test('test drives page: a future drive cannot be completed; completed tab', async () => {
  const page = app();
  await page.goto('/crm/test-drives');
  await settled(page);
  await expect(rows(page, 'Test drives')).toHaveCount(4);
  await action(page, 'Complete').click();
  const form = dialog(page, /test drive$/);
  await field(form, 'Customer feedback').fill('Liked the ride quality');
  await field(form, 'Rating').selectOption('4');
  await action(form, 'Mark completed').click();
  await expect(form.locator('form [role=alert]')).toContainText(/before/i);
  await action(form, 'Close').click();
  await expect(form).toHaveCount(0);
  await page.locator('button[aria-pressed]', { hasText: /^Completed / }).click();
  await settled(page);
  expect(await rows(page, 'Test drives').count()).toBeGreaterThan(0);
});

test('WhatsApp: the chats tab shows its empty state when nobody has written', async () => {
  const page = app();
  await page.goto('/crm/whatsapp');
  await settled(page);
  await expect(page.getByRole('heading', { name: 'WhatsApp' })).toBeVisible();
  await expect(page.locator('main')).toContainText('No open chats');
});

test('mark lost cancels open activity and blocks scheduling', async () => {
  const page = app();
  await page.goto('/crm/leads/LEAD-0016');
  await settled(page);
  await fromMenu(page, 'Mark lost');
  await expect(page.locator('main')).toContainText('marked as lost');
  await expect(page.getByRole('button', { name: 'Schedule follow-up', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Schedule test drive', exact: true })).toHaveCount(0);
  await expect(card(page, 'Activity')).toContainText('Nothing planned');
  await expect(history(page).filter({ hasText: 'cancelled' }).first()).toBeVisible();
});

test('dashboard reflects CRM: active leads and task links', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  // 9 seed active leads − LEAD-0016 (lost) = 8; Test Buyer was created and converted.
  const activeLeads = page.locator('section[aria-label="Key metrics"] > *').filter({ hasText: /^Active leads/ });
  expect((await activeLeads.innerText()).split(/\n+/)).toContain('8');
  const showAll = card(page, 'Pending tasks').getByRole('button', { name: /See all/ });
  if (await showAll.count()) await showAll.click();
  const links = await card(page, 'Pending tasks').locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect(links).toContain('/crm/follow-ups');
  expect(links).toContain('/crm/test-drives');
  expect(links.some((href) => /^\/crm\/leads\/LEAD-/.test(href))).toBe(true);
});

test('Sales Executive: can create and edit, no delete', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/crm/leads/LEAD-0012');
  for (const name of ['Edit', 'Convert to customer', 'Schedule follow-up']) await expect(action(page, name)).toBeVisible();
  await openMenu(page);
  await expect(page.getByRole('menuitem', { name: 'Mark lost' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toHaveCount(0);
  await page.goto('/crm/leads');
  await settled(page);
  await expect(action(page, 'New lead')).toBeVisible();
});

test('admin delete removes a lead', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/crm/leads/LEAD-0002');
  await fromMenu(page, 'Delete');
  await expect(page).toHaveURL(/\/crm\/leads$/);
  await expect(rows(page, 'Leads')).toHaveCount(17); // 17 seed + Test Buyer − LEAD-0002
});

test('Inventory and Accounts roles cannot open CRM', async () => {
  const page = app();
  for (const email of [USERS.inventory, USERS.accounts]) {
    await signInAs(page, email, '/crm/leads');
    await expect(page.locator('main')).toContainText('Access restricted');
    await expect(page.locator('nav a', { hasText: /^CRM$/ })).toHaveCount(0);
  }
});

test('not-found lead shows a clear message', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/crm/leads/LEAD-9999');
  await expect(page.locator('main')).toContainText('Lead not found');
});

test('mobile 375px: CRM pages have no horizontal page scroll', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/crm', '/crm/leads', newLeadPath, '/crm/customers/CUS-0005', '/crm/follow-ups']) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, path);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test('error state: a failing list shows an error with retry', async () => {
  const page = app();
  await page.route('**/api/crm/leads*', (route) => route.abort('connectionrefused'));
  await page.goto('/crm/leads');
  await expect(page.locator('main')).toContainText('Could not load this information');
  await expect(page.locator('main')).toContainText('Try again');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
