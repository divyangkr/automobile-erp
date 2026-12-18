import { expect, test, type Page } from '@playwright/test';
import {
  action,
  card,
  chooseFilter,
  dialog,
  expectFieldError,
  expectNoHorizontalScroll,
  field,
  fromMenu,
  rows,
  settled,
  sharedPage,
  signInAs,
  USERS,
} from './support';

/**
 * Registrations (RTO): start one from a booking (details come from the booking), work through the checklist,
 * record the VAHAN application, an objection, approval, the number and the RC; roles and states.
 * Uses BKG-0014, which no other browser test registers.
 */

const app = sharedPage();

/** A folded card (FoldCard) by its title; its text can be read while closed. */
const fold = (page: Page, title: string) => page.locator('section', { has: page.locator(`xpath=./details/summary/h2[normalize-space(.)="${title}"]`) });
const DOCUMENTS = [/^Form 20 /, /^Form 21 /, /^Form 22 /, /^Vehicle invoice /, /^Insurance policy /, /^Identity proof /, /^Address proof /, /^PAN card or Form 60 /];

test('list: seed registrations, status filter and search', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/rto');
  const list = rows(page, 'Registrations');
  await expect(list.filter({ hasText: 'BK/26-27/0013' })).toContainText('Needs 4 documents');
  await chooseFilter(page, 'Status', 'Pending with RTO');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('BK/26-27/0011');
  await expect(list.first()).toContainText('Needs objection fixed');
  await action(page, 'Clear filters').click();
  await field(page, 'Search').fill('MH12VK4521');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('MH 12 VK 4521');
  await action(page, 'Clear filters').click();
});

test('start a registration from the booking; customer and vehicle are filled in', async () => {
  const page = app();
  await page.goto('/sales/bookings/BKG-0014');
  await settled(page);
  await expect(card(page, 'Delivery')).toContainText('Registration not started');
  // A paper collected early goes to the registration's checklist.
  await card(page, 'Delivery').getByRole('checkbox', { name: /^Identity proof/ }).click();
  await expect(page.locator('main')).toContainText('Identity proof collected.');
  await action(page, 'Start registration →').click();
  const box = dialog(page, 'New registration');
  await expect(field(box, 'Booking')).toHaveValue('BKG-0014');
  await expect(box).toContainText('Shalini Gupta');
  await expect(field(box, 'Government fees (₹)')).toHaveValue('1,41,900');
  await field(box, 'RTO office').fill('');
  await action(box, 'Start registration').click();
  await expectFieldError(box, 'RTO office', 'RTO office is required');
  await field(box, 'RTO office').fill('MH-12 Pune');
  await action(box, 'Start registration').click();
  await expect(page).toHaveURL(/\/rto\/REG-\d+/);
  await settled(page);
  await expect(page.locator('main')).toContainText('Registration started');
  await expect(card(page, 'Customer and vehicle')).toContainText('Shalini Gupta');
  await expect(card(page, 'Document checklist')).toContainText('1 of 8');
});

test('checklist and insurance, then the VAHAN application number (unique)', async () => {
  const page = app();
  await expect(page.locator('main')).toContainText('Complete the checklist');
  await action(page, 'Add insurance').click();
  const edit = dialog(page, 'Edit registration');
  await field(edit, 'Insurer').fill('Demo General Insurance');
  await field(edit, 'Policy number').fill('DGI/E2E/0001');
  await action(edit, 'Save').click();
  await expect(page.locator('main')).toContainText('Registration saved.');

  for (const name of DOCUMENTS) {
    const box = page.getByRole('checkbox', { name });
    if ((await box.getAttribute('aria-checked')) === 'false') await box.click();
    await expect(box).toBeChecked();
  }
  await expect(card(page, 'Document checklist')).toContainText('8 of 8');

  await action(page, 'Record submission').click();
  const submit = dialog(page, 'Record submission');
  await action(submit, 'Save').click();
  await expectFieldError(submit, 'VAHAN application number', 'VAHAN application number is required');
  await field(submit, 'VAHAN application number').fill('MH26091800142');
  await action(submit, 'Save').click();
  await expectFieldError(submit, 'VAHAN application number', /REG-0001/);
  await field(submit, 'VAHAN application number').fill('MH-E2E-0001');
  await action(submit, 'Save').click();
  await expect(page.locator('main')).toContainText('Application submitted and approved; number MH 12 AA 0001 allotted.');
  await page.locator('summary', { hasText: 'Document checklist' }).click();
  await expect(page.getByRole('checkbox', { name: DOCUMENTS[0] })).toBeDisabled();
});

test('approved and numbered on submission (VAHAN not connected); number corrections; then the RC', async () => {
  const page = app();
  await expect(fold(page, 'History')).toContainText('Approved automatically');
  await expect(fold(page, 'History')).toContainText('MH12AA0001, allotted automatically');
  await fromMenu(page, 'Change registration number');
  const number = dialog(page, 'Change registration number');
  await field(number, 'Registration number').fill('MH12AB12');
  await action(number, 'Save').click();
  await expectFieldError(number, 'Registration number', /Enter a number like/);
  await field(number, 'Registration number').fill('mh 12 ze 4040');
  await action(number, 'Save').click();
  await expect(page.locator('main')).toContainText('MH 12 ZE 4040');

  const tell = card(page, 'Tell the customer');
  await expect(tell).toContainText('Its number is MH 12 ZE 4040');
  await expect(tell.getByRole('link', { name: 'Open in WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/91\d{10}\?text=/);
  await tell.getByRole('button', { name: 'Mark as told' }).click();
  await expect(page.locator('main')).toContainText('the customer has been told');
  await expect(tell).toHaveCount(0);

  await action(page, 'RC generated').click();
  await action(dialog(page, 'RC generated'), 'Save').click();
  await expect(page.locator('main')).toContainText('RC recorded as generated.');
  await action(page, 'RC received').click();
  await action(dialog(page, 'RC received'), 'Save').click();
  await expect(page.locator('main')).toContainText('RC received. Hand it to the customer.');
  await expect(page.getByRole('region', { name: 'Next step' })).toHaveCount(0);
  await expect(fold(page, 'History')).toContainText('Priya Sharma');
  await expect(fold(page, 'RTO application')).toContainText('Not connected to VAHAN');

  await page.goto('/sales/bookings/BKG-0014');
  await settled(page);
  await expect(card(page, 'Delivery')).toContainText('RC received');
});

test('a seed application still with the RTO: an objection blocks approval until resolved', async () => {
  const page = app();
  await page.goto('/rto/REG-0004');
  await settled(page);
  await fromMenu(page, 'Add RTO remark');
  const remark = dialog(page, 'Add RTO remark');
  await field(remark, 'Remark').fill('Form 22 not signed');
  await action(remark, 'Save').click();
  await expect(card(page, 'RTO remarks')).toContainText('Objection');
  await expect(page.locator('main')).toContainText('Resolve the RTO objection');

  await page.getByRole('button', { name: 'Resolve: Form 22 not signed' }).click();
  await action(dialog(page, 'Resolve objection'), 'Resolve').click();
  await expect(page.locator('main')).toContainText('Objection resolved.');

  await action(page, 'Record response').click();
  const response = dialog(page, 'Record RTO response');
  await field(response, 'RTO status').selectOption('approved');
  await action(response, 'Save').click();
  await expect(page.locator('main')).toContainText('Approval recorded');
});

test('roles: Inventory and Accounts can look but not change; Admin deletes one not yet submitted', async () => {
  const page = app();
  await signInAs(page, USERS.inventory, '/rto');
  await expect(rows(page, 'Registrations').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'New registration' })).toHaveCount(0);
  await page.goto('/rto/REG-0005');
  await settled(page);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: DOCUMENTS[0] })).toBeDisabled();

  await signInAs(page, USERS.accounts, '/rto/REG-0003');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record response' })).toHaveCount(0);

  await signInAs(page, USERS.admin, '/rto/REG-0005');
  await fromMenu(page, 'Delete');
  await expect(page).toHaveURL(/\/rto$/);
});

test('not-found and error states', async () => {
  const page = app();
  await page.goto('/rto/REG-9999');
  await expect(page.locator('main')).toContainText('Registration not found');
  await page.route('**/api/registrations*', (route) => route.abort('connectionrefused'));
  await page.goto('/rto');
  await expect(page.locator('main')).toContainText('Could not load this information');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('mobile 375px: Registration pages have no horizontal page scroll', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/rto', '/rto/new', '/rto/REG-0003']) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, path);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});
