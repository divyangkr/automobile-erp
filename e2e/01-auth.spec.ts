import { expect, test } from '@playwright/test';
import { button, fromMenu, sharedPage, navItems } from './support';

/** Phase 3: sign-in, sessions, role-based navigation and user administration. */

const app = sharedPage();

test('signed-out visit to /dashboard redirects to /login?next=', async () => {
  const page = app();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
  await expect(page.locator('body')).toContainText('Priya Sharma');
});

test('login form shows client-side validation errors', async () => {
  const page = app();
  await button(page, 'Sign in with email').click(); // hidden behind a link while sample users are shown
  await button(page, 'Sign in').click();
  await expect(page.locator('body')).toContainText('Email is required');
  await expect(page.locator('body')).toContainText('Password is required');
  await page.locator('input[type=email]').fill('not-an-email');
  await button(page, 'Sign in').click();
  await expect(page.locator('body')).toContainText('Email must be a valid email address');
});

test('wrong password shows the API error', async () => {
  const page = app();
  await page.locator('input[type=email]').fill('admin@demomotors.in');
  await page.locator('input[type=password]').fill('wrong-password');
  await button(page, 'Sign in').click();
  await expect(page.locator('body')).toContainText('Incorrect email or password');
});

test('password sign-in as Sales Executive lands on /dashboard', async () => {
  const page = app();
  await page.locator('input[type=email]').fill('priya.sharma@demomotors.in');
  await page.locator('input[type=password]').fill('Demo@123');
  await button(page, 'Sign in').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('body')).toContainText('Recent activity');
  expect(await navItems(page)).toEqual(['Dashboard', 'CRM', 'Sales', 'RTO', 'Inventory']);
  await expect(page.locator('body')).toContainText('Sales Executive');
});

test('Sales Executive sees "Access restricted" on /finance and /admin/users', async () => {
  const page = app();
  await page.goto('/finance');
  await expect(page.locator('body')).toContainText('Access restricted');
  await expect(page.locator('body')).toContainText('No access to Finance');
  await page.goto('/admin/users');
  await expect(page.locator('body')).toContainText('Access restricted');
});

test('session survives a reload', async () => {
  const page = app();
  await page.goto('/crm');
  await expect(page.locator('body')).toContainText('Lead pipeline');
});

test('switch user from the header menu to the Administrator', async () => {
  const page = app();
  await page.locator('[aria-controls^="user-menu"]:visible').click();
  await expect(page.locator('[id^="user-menu"]:visible')).toContainText('Rajesh Kulkarni');
  await page.locator('[id^="user-menu"]:visible button', { hasText: 'Rajesh Kulkarni' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('body')).toContainText('Administrator');
  const nav = await navItems(page);
  expect(nav).toHaveLength(8); // with RTO
  expect(nav).toContain('Users & roles');
});

test('admin Users & roles page loads users and roles', async () => {
  const page = app();
  await page.goto('/admin/users');
  await expect(page.locator('body')).toContainText('What each role can do');
  await expect(page.locator('body')).toContainText('priya.sharma@demomotors.in');
  await expect(page.locator('body')).toContainText('Inactive');
});

test('create-user form: client errors, API conflict on a field, then success', async () => {
  const page = app();
  await button(page, 'Add user').click();
  await expect(page.locator('body')).toContainText('New user');
  await button(page, 'Create user').click();
  await expect(page.locator('body')).toContainText('Name is required');
  await expect(page.locator('body')).toContainText('Role is required');
  await page.locator('form input[autocomplete=off]:not([type=email])').first().fill('Test Person');
  await page.locator('form input[type=email]').fill('priya.sharma@demomotors.in');
  await page.locator('form select').selectOption('inventory_manager');
  await page.locator('form input[type=password]').fill('Password1');
  await button(page, 'Create user').click();
  await expect(page.locator('body')).toContainText('already exists');
  await page.locator('form input[type=email]').fill('test.person@demomotors.in');
  await button(page, 'Create user').click();
  await expect(page.locator('body')).toContainText('Test Person has been added.');
  await expect(page.locator('body')).toContainText('test.person@demomotors.in');
});

test('deactivate, then delete the new user', async () => {
  const page = app();
  const row = page.locator('tr', { hasText: 'test.person@' });
  await fromMenu(row, 'Deactivate', /^Actions for /);
  await expect(page.locator('body')).toContainText('Test Person has been deactivated.');
  await fromMenu(row, 'Delete', /^Actions for /);
  await expect(page.locator('body')).toContainText('Test Person has been deleted.');
  await expect(page.locator('body')).not.toContainText('test.person@');
});

test('sign out returns to /login and protects pages again', async () => {
  const page = app();
  await page.locator('[aria-controls^="user-menu"]:visible').click();
  await page.locator('[id^="user-menu"]:visible button', { hasText: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => localStorage.getItem('erp.authToken'))).toBeNull();
  await page.goto('/inventory');
  await expect(page).toHaveURL(/\/login/);
});

test('an invalid saved token shows "session has ended" on the login page', async () => {
  const page = app();
  await page.evaluate(() => localStorage.setItem('erp.authToken', 'forged.token'));
  await page.goto('/crm');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('body')).toContainText('Your session has ended');
});

test('one-click demo sign-in as Accounts Executive returns to ?next=; mobile layout', async () => {
  const page = app();
  await page.getByRole('button', { name: /Sneha Iyer/ }).click();
  // Returns to the ?next= page (/crm), which this role cannot open.
  await expect(page).toHaveURL(/\/crm$/);
  await expect(page.locator('body')).toContainText('Accounts Executive');
  await expect(page.locator('body')).toContainText('Access restricted');
  expect(await navItems(page)).toEqual(['Dashboard', 'Sales', 'RTO', 'Finance']);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/finance');
  await expect(page.locator('body')).toContainText('Accounts receivable');
  await page.setViewportSize({ width: 1440, height: 1000 });
});

test('API down: a saved session shows "Cannot connect" with retry', async () => {
  const page = app();
  await page.route('http://localhost:4100/api/**', (route) => route.abort('connectionrefused'));
  await page.goto('/login');
  await page.evaluate(() => localStorage.setItem('erp.authToken', 'some.token'));
  await page.goto('/dashboard');
  await expect(page.locator('body')).toContainText('Cannot connect to the ERP server');
  await expect(page.locator('body')).toContainText('Try again');
});

test('API down: the login page shows the demo-accounts error', async () => {
  const page = app();
  await page.evaluate(() => localStorage.removeItem('erp.authToken'));
  await page.goto('/login');
  await expect(page.locator('body')).toContainText('Cannot reach the API');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
