import { expect, test } from '@playwright/test';
import {
  API,
  action,
  card,
  chooseFilter,
  dialog,
  expectFieldError,
  expectNoHorizontalScroll,
  expectOptionsLoaded,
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
 * Employees: directory, a new employee, application access and roles, the attendance register, making an employee
 * inactive (access removed), departments, the Dashboard card, roles and states. One story, in order.
 */

const app = sharedPage();
let employeePath = '/employees/EMP-0009';

test('directory: active staff by default, department filter and search', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/employees');
  await expect(rows(page, 'Employees')).toHaveCount(7);
  await chooseFilter(page, 'Department', 'Sales');
  await expect(rows(page, 'Employees')).toHaveCount(2);
  await expect(rows(page, 'Employees').first()).toContainText('Sales Executive');
  await chooseFilter(page, 'Department', 'All departments');
  await chooseFilter(page, 'Status', 'Inactive');
  await expect(rows(page, 'Employees')).toHaveCount(1);
  await expect(rows(page, 'Employees').first()).toContainText('Kavita Deshmukh');
  await chooseFilter(page, 'Status', 'Active');
  await field(page, 'Search').fill('nobody at all');
  await expect(page.locator('main')).toContainText('No employees match these filters');
});

test('add employee: validation, duplicate email on its field, then created', async () => {
  const page = app();
  await page.goto('/employees/new');
  const form = dialog(page, 'New employee');
  await expectOptionsLoaded(field(form, 'Department'));
  await action(form, 'Add employee').click();
  await expectFieldError(form, 'Full name', 'Full name is required');
  await expectFieldError(form, 'Department', 'Department is required');

  await field(form, 'Full name').fill('Neha Kulkarni');
  await field(form, 'Designation').fill('Sales Consultant');
  await field(form, 'Department').selectOption({ label: 'Sales' });
  await field(form, 'Phone').fill('9822011009');
  await field(form, 'Email').fill('priya.sharma@demomotors.in');
  await action(form, 'Add employee').click();
  await expectFieldError(form, 'Email', /already uses this email/);
  await field(form, 'Email').fill('neha.kulkarni@demomotors.in');
  await action(form, 'Add employee').click();

  await expect(page).toHaveURL(/\/employees\/EMP-\d{4}\?created=1$/);
  employeePath = new URL(page.url()).pathname;
  await expect(page.locator('h1')).toHaveText('Neha Kulkarni');
  await expect(page.locator('main')).toContainText('Employee added.');
  await expect(card(page, 'Application access')).toContainText('This employee cannot sign in.');
});

test('application access: give access with a role, then change the role', async () => {
  const page = app();
  const access = card(page, 'Application access');
  await action(page, 'Give access').click(); // the next step
  const give = dialog(page, 'Give Neha Kulkarni access');
  await expectOptionsLoaded(field(give, 'Role'));
  await expect(field(give, 'Role')).toHaveValue('sales_executive'); // suggested for Sales
  await action(give, 'Create account').click();
  await expectFieldError(give, 'Temporary password', 'Temporary password is required');
  await field(give, 'Temporary password').fill('Password1');
  await action(give, 'Create account').click();
  await expect(page.locator('main')).toContainText('Neha Kulkarni can now sign in as neha.kulkarni@demomotors.in.');
  await expect(access).toContainText('Sales Executive');

  await action(access, 'Change role').click();
  const change = dialog(page, "Change Neha Kulkarni's role");
  await field(change, 'Role').selectOption('accounts_executive');
  await action(change, 'Save role').click();
  await expect(page.locator('main')).toContainText('now has the Accounts Executive role');
  const login = await page.request.post(`${API}/auth/login`, { data: { email: 'neha.kulkarni@demomotors.in', password: 'Password1' } });
  expect(login.status()).toBe(200);
});

test('attendance register: mark the day, save, then see the records', async () => {
  const page = app();
  await page.goto('/employees/attendance');
  await settled(page);
  const register = card(page, 'Daily register');
  await expect(register.locator('tbody tr')).toHaveCount(8);
  await register.getByRole('radiogroup', { name: 'Attendance for Neha Kulkarni' }).getByText('Leave', { exact: true }).click();
  await register.getByLabel('Notes for Neha Kulkarni').fill('Induction at the regional office');
  await action(register, 'Mark the rest present').click();
  await expect(register).toContainText('Everyone marked');
  await action(register, 'Save register').click();
  await expect(page.locator('main')).toContainText('saved: 8 employees');

  await page.getByRole('button', { name: 'Day by day' }).click();
  await chooseFilter(page, 'Employee', `Neha Kulkarni (${employeePath.split('/').pop()})`);
  await expect(rows(page, 'Attendance records')).toHaveCount(1);
  await expect(rows(page, 'Attendance records').first()).toContainText('Leave');
  await chooseFilter(page, 'Status', 'Absent');
  await expect(page.locator('main')).toContainText('No attendance matches these filters');
  await page.getByRole('button', { name: 'Summary for the period' }).click();
  await expect(rows(page, 'Attendance summary').first()).toBeVisible();
});

test('making an employee inactive removes access and new work', async () => {
  const page = app();
  await page.goto(employeePath);
  await settled(page);
  await fromMenu(page, 'Make inactive');
  await expect(page.locator('main')).toContainText('Neha Kulkarni is now inactive.');
  await expect(page.locator('main')).toContainText('Inactive employee');
  const access = card(page, 'Application access');
  await expect(access).toContainText('Disabled');
  await expect(access.getByRole('button', { name: 'Enable access', exact: true })).toHaveCount(0);
  const login = await page.request.post(`${API}/auth/login`, { data: { email: 'neha.kulkarni@demomotors.in', password: 'Password1' } });
  expect(login.status()).toBe(401);

  await page.goto('/employees/attendance');
  await settled(page);
  await expect(card(page, 'Daily register').locator('tbody tr')).toHaveCount(7); // inactive staff are not marked

  await page.goto(employeePath);
  await settled(page);
  await action(page, 'Reactivate').click();
  await expect(page.locator('main')).toContainText('Application access stays disabled until it is enabled.');
  await action(card(page, 'Application access'), 'Enable access').click();
  await expect(page.locator('main')).toContainText('Application access enabled for Neha Kulkarni.');
});

test('departments: add, duplicate name refused, occupied departments kept', async () => {
  const page = app();
  await page.goto('/employees/departments');
  await settled(page);
  await expect(rows(page, 'Departments')).toHaveCount(5);
  await openMenu(page, 'Actions for Sales');
  await expect(page.getByRole('menuitem', { name: 'Delete Sales' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await action(page, 'Add department').click();
  const form = dialog(page, 'Add department');
  await field(form, 'Name').fill('sales');
  await action(form, 'Add department').click();
  await expectFieldError(form, 'Name', /already a Sales department/);
  await field(form, 'Name').fill('Workshop');
  await action(form, 'Add department').click();
  await expect(page.locator('main')).toContainText('Workshop department added.');
  await fromMenu(page, 'Delete Workshop', 'Actions for Workshop');
  await expect(page.locator('main')).toContainText('Workshop deleted.');
});

test('dashboard: workforce card for administrators', async () => {
  const page = app();
  await page.goto('/dashboard');
  await settled(page);
  const team = card(page, 'Workforce');
  await expect(team).toContainText('Active employees');
  await expect(team).toContainText('8');
  await expect(team).toContainText('present');
});

test('other roles have no access to Employees', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/employees');
  await expect(page.locator('body')).toContainText('Access restricted');
  await page.goto('/dashboard');
  await settled(page);
  await expect(page.locator('body')).not.toContainText('Attendance today');
});

test('error state, and every Employees page fits a 375px screen', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/employees');
  await failRequests(page, '**/api/employees?*');
  await page.goto('/employees');
  await expect(page.locator('body')).toContainText('Could not load this information');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/employees', '/employees/new', employeePath, '/employees/attendance', '/employees/departments']) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, `${path} at 375px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});
