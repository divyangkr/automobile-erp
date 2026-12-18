import { expect, test } from '@playwright/test';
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
  rows,
  settled,
  sharedPage,
  signInAs,
  USERS,
} from './support';

/**
 * Inventory: catalogue, adding an incoming vehicle, receiving and inspection, allocation through Sales,
 * stock filters, roles and states. One story, in order; runs after 04-sales on the same data.
 */

const app = sharedPage();
let vehiclePath = '/inventory/stock/VEH-0001';

test('overview: stock figures, receiving queue and low stock', async () => {
  const page = app();
  await signInAs(page, USERS.inventory, '/inventory');
  for (const text of ['Available', 'Reserved', 'Incoming', 'Total stock', 'Stock ageing', 'Low stock']) {
    await expect(page.locator('main')).toContainText(text);
  }
  await expect(card(page, 'Showroom floor')).toContainText(/(49|50) vehicles/); // stock on hand: 50 in the seed, 49 after 04-sales delivers one; the floor draws a sample
  await expect(card(page, 'Showroom floor').locator('li').first()).toBeVisible();
  const receiving = card(page, 'Receiving');
  await expect(receiving.locator('li', { hasText: 'In transit' })).toContainText('4');
  await expect(receiving.locator('li', { hasText: 'Awaiting inspection' })).toContainText('1');
  await expect(receiving.locator('li', { hasText: 'Inspection failed' })).toContainText('1');
  await expect(card(page, 'Low stock')).toBeVisible(); // every variant has 3 or more in the seed data
});

test('catalogue: lists variants with stock; validation and duplicate names', async () => {
  const page = app();
  await page.goto('/inventory/catalogue');
  await settled(page);
  await expect(rows(page, 'Catalogue')).toHaveCount(10);
  const sedanVx = rows(page, 'Catalogue').filter({ has: page.getByRole('link', { name: 'Sedan VX', exact: true }) });
  await expect(sedanVx).toContainText('₹11,45,000');

  await action(page, 'Add variant').click();
  const form = dialog(page, 'Add variant');
  await expect(form).toBeVisible();
  await action(form, 'Add variant').click(); // the submit button
  await expectFieldError(form, 'Model', 'Model is required');
  await expectFieldError(form, 'Colours', 'Colours is required');

  await field(form, 'Model').fill('Sedan');
  await field(form, 'Variant').fill('vx');
  await field(form, 'Body type').selectOption('sedan');
  await field(form, 'Fuel type').selectOption('petrol');
  await field(form, 'Transmission').selectOption('manual');
  await field(form, 'Ex-showroom price (₹)').fill('1199000');
  await field(form, 'Colours').fill('Pristine White, Ocean Blue');
  await action(form, 'Add variant').click();
  await expectFieldError(form, 'Variant', /already in the catalogue/);

  await field(form, 'Variant').fill('ZX Turbo');
  await action(form, 'Add variant').click();
  await expect(page.locator('main')).toContainText('Variant added to the catalogue.');
  await expect(page.locator('h1')).toHaveText('Sedan ZX Turbo');
  await expect(card(page, 'Vehicles')).toContainText('No vehicles of this variant yet');
});

test('add incoming vehicle: validation, catalogue colours, duplicate VIN on its field', async () => {
  const page = app();
  await page.goto('/inventory/stock/new');
  const form = dialog(page, 'Add incoming vehicle');
  await expectOptionsLoaded(field(form, 'Model and variant'));
  await action(form, 'Add vehicle').click();
  await expectFieldError(form, 'Model and variant', 'Model and variant is required');
  await expectFieldError(form, 'VIN (chassis number)', 'VIN is required');

  await field(form, 'Model and variant').selectOption({ label: 'Hatchback ZX' });
  await expectOptionsLoaded(field(form, 'Colour'));
  await field(form, 'Colour').selectOption('Fiery Red');
  await field(form, 'VIN (chassis number)').fill('BADVIN');
  await field(form, 'Engine number').fill('NVKPHB21900002');
  await action(form, 'Add vehicle').click();
  await expectFieldError(form, 'VIN (chassis number)', /17 letters/);

  await field(form, 'VIN (chassis number)').fill('MA1HB21LXRK100002'); // VEH-0016's VIN
  await action(form, 'Add vehicle').click();
  await expectFieldError(form, 'VIN (chassis number)', /already exists/);

  await field(form, 'VIN (chassis number)').fill('ma1hb21zxrk900002');
  await field(form, 'Purchase price (₹)').fill('734700');
  await action(form, 'Add vehicle').click();
  await expect(page.locator('main')).toContainText('Vehicle added to Inventory.');
  await expect(page.locator('main')).toContainText('MA1HB21ZXRK900002');
  await expect(page.locator('main')).toContainText('In transit');
  vehiclePath = new URL(page.url()).pathname;
  await expect(action(page, 'Record arrival')).toBeVisible();
});

test('receiving queue lists vehicles by stage', async () => {
  const page = app();
  await page.goto('/inventory/receiving');
  await settled(page);
  await expect(page.getByRole('button', { name: 'In transit 5', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Inspection failed/ }).click();
  await expect(rows(page, 'Inspection failed')).toHaveCount(1);
  await expect(rows(page, 'Inspection failed').first()).toContainText('Scratch on rear bumper');
  await page.getByRole('button', { name: /^Awaiting inspection/ }).click();
  await expect(rows(page, 'Awaiting inspection').first()).toContainText('VEH-0029');
});

test('receive and inspect VEH-0026; only then can Sales allocate it', async () => {
  const page = app();
  await page.goto('/inventory/stock/VEH-0026');
  await settled(page);
  await action(page, 'Record arrival').click();
  await action(dialog(page, 'Record arrival'), 'Record arrival').click();
  await expect(page.locator('main')).toContainText('Arrival recorded');

  await action(page, 'Inspect vehicle').click();
  const inspect = dialog(page, 'Inspect vehicle');
  await field(inspect, 'Result').selectOption('failed');
  await action(inspect, 'Save inspection').click();
  await expectFieldError(inspect, 'Notes', 'Describe what failed the inspection');
  await field(inspect, 'Notes').fill('Charging port cover missing');
  await action(inspect, 'Save inspection').click();
  await expect(page.locator('main')).toContainText('Inspection failure recorded');
  await expect(page.locator('main')).toContainText('Charging port cover missing');

  await action(page, 'Inspect again').click();
  const again = dialog(page, 'Inspect again');
  await field(again, 'Result').selectOption('passed');
  await action(again, 'Save inspection').click();
  await expect(page.locator('main')).toContainText('available for Sales to allocate');
  await expect(card(page, 'Arrival and inspection')).toContainText('Amit Patil');
  // The booking waiting for this model, variant and colour is offered here too.
  const waiting = card(page, 'Waiting for this car');
  await expect(waiting).toContainText('BK/26-27/0016');
  await expect(action(waiting, 'Allocate')).toBeVisible();

  await page.goto('/sales/bookings/BKG-0016');
  await settled(page);
  await action(page, 'Allocate vehicle').click();
  const picker = dialog(page, 'Allocate a vehicle');
  await expectOptionsLoaded(field(picker, 'Allocate vehicle'));
  await field(picker, 'Allocate vehicle').selectOption('VEH-0026');
  await action(picker, 'Allocate').click();
  await expect(page.locator('main')).toContainText('VEH-0026 allocated');
  const allocated = page.locator('main').getByRole('link', { name: /VEH-0026 allocated .* in the yard/ });
  await expect(allocated).toBeVisible();

  await allocated.click();
  await expect(page).toHaveURL(/\/inventory\/stock\/VEH-0026$/);
  await settled(page);
  await expect(card(page, 'Booking')).toContainText('BK/26-27/0016');
  await expect(page.locator('main')).toContainText('Reserved');
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
});

test('stock list: status filter, search and reset', async () => {
  const page = app();
  await page.goto('/inventory/stock');
  await settled(page);
  const list = rows(page, 'Vehicles');
  await chooseFilter(page, 'Status', 'Inspection failed');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('VEH-0030');
  await action(page, 'Clear filters').click();
  await field(page, 'Search').fill('BK/26-27/0016');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('VEH-0026');
  await action(page, 'Clear filters').click();
  await expect(field(page, 'Search')).toHaveValue('');
});

test('admin can delete a vehicle entered by mistake', async () => {
  const page = app();
  await signInAs(page, USERS.admin, vehiclePath);
  await fromMenu(page, 'Delete');
  await expect(page).toHaveURL(/\/inventory\/stock$/);
});

test('Sales Executive can view stock but not change it; Accounts cannot open Inventory', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/inventory/stock');
  await expect(rows(page, 'Vehicles').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add incoming vehicle' })).toHaveCount(0);
  await page.goto('/inventory/stock/VEH-0029');
  await settled(page);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Inspect vehicle', exact: true })).toHaveCount(0);

  await signInAs(page, USERS.accounts, '/inventory');
  await expect(page.locator('main')).toContainText('Access restricted');
});

test('procurement: plan an order, place it, record allocation and dispatch; the car then goes to Receiving', async () => {
  const page = app();
  await signInAs(page, USERS.inventory, '/inventory/procurement');
  await expect(rows(page, 'Purchase orders')).toHaveCount(3);
  await expect(rows(page, 'Suggested orders').first()).toBeVisible();

  await action(page, 'New order').click();
  const form = dialog(page, 'New purchase order');
  await expectOptionsLoaded(field(form, 'Model and variant (line 1)'));
  await action(form, 'Save draft order').click();
  await expectFieldError(form, 'Model and variant (line 1)', 'Choose the model and variant');
  await field(form, 'Model and variant (line 1)').selectOption({ label: 'Hatchback LX' });
  await field(form, 'Colour').selectOption('Ocean Blue');
  await field(form, 'Quantity').fill('2');
  await action(form, 'Save draft order').click();
  await expect(page).toHaveURL(/\/inventory\/procurement\/PO-0004/);
  await expect(page.locator('h1')).toHaveText('Purchase order PO/26-27/0004');
  await expect(page.locator('main')).toContainText('Draft');

  await action(page, 'Place order').click();
  await action(dialog(page, 'Place order'), 'Place order').click();
  await expect(page.locator('main')).toContainText('Order placed');

  await page.getByRole('button', { name: 'Allocate', exact: true }).click();
  const allocate = dialog(page, 'Record allocation');
  await field(allocate, 'How many').fill('2');
  await action(allocate, 'Record allocation').click();
  await expect(rows(page, 'Allocated vehicles')).toHaveCount(2);

  await page.getByRole('button', { name: 'Dispatch vehicle 1' }).click();
  const dispatch = dialog(page, 'Record dispatch');
  await action(dispatch, 'Record dispatch').click();
  await expectFieldError(dispatch, 'VIN (chassis number)', 'VIN is required');
  await field(dispatch, 'VIN (chassis number)').fill('MA1HB21LXRK000007'); // VEH-0030 has it
  await field(dispatch, 'Engine number').fill('NVKPHB21000901');
  await action(dispatch, 'Record dispatch').click();
  await expectFieldError(dispatch, 'VIN (chassis number)', /already exists/);
  await field(dispatch, 'VIN (chassis number)').fill('MA1HB21LXRK800001');
  await action(dispatch, 'Record dispatch').click();
  await expect(page.locator('main')).toContainText('Dispatched');
  const sent = rows(page, 'Allocated vehicles').first();
  await expect(sent).toContainText('In transit');

  await sent.getByRole('link', { name: 'Hatchback LX' }).click();
  await settled(page);
  await expect(page.locator('main')).toContainText('PO/26-27/0004');
  await expect(page.getByRole('button', { name: 'Record arrival' })).toBeVisible();
});

test('procurement: Sales can look but not change orders; Accounts cannot open them', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/inventory/procurement');
  await expect(rows(page, 'Purchase orders').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'New order' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Plan order' })).toHaveCount(0);
  await page.goto('/inventory/procurement/PO-0003');
  await settled(page);
  await expect(page.locator('h1')).toHaveText('Purchase order PO/26-27/0003');
  await expect(page.getByRole('button', { name: 'Place order' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);

  await signInAs(page, USERS.accounts, '/inventory/procurement');
  await expect(page.locator('main')).toContainText('Access restricted');
});

test('error and not-found states', async () => {
  const page = app();
  await signInAs(page, USERS.inventory, '/inventory/stock/VEH-9999');
  await expect(page.locator('main')).toContainText('Vehicle not found');
  await page.route('**/api/inventory/vehicles*', (route) => route.abort('connectionrefused'));
  await page.goto('/inventory/stock');
  await expect(page.locator('main')).toContainText('Could not load this information');
  await expect(page.locator('main')).toContainText('Try again');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('mobile 375px: Inventory pages have no horizontal page scroll', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of [
    '/inventory',
    '/inventory/stock',
    '/inventory/stock/new',
    '/inventory/stock/VEH-0030',
    '/inventory/receiving',
    '/inventory/procurement',
    '/inventory/procurement/new',
    '/inventory/procurement/PO-0001',
    '/inventory/catalogue',
    '/inventory/catalogue/VAR-0001',
  ]) {
    await page.goto(path);
    await settled(page);
    await expectNoHorizontalScroll(page, path);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
});
