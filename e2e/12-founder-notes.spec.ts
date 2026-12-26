import { expect, test } from '@playwright/test';
import { action, dialog, expectNoHorizontalScroll, settled, sharedPage, signInAs, USERS } from './support';

/** Founder's notes: administrators add and edit them; others do not see the page. The API has no AI key here, so "Try a question" says search is off. */

const app = sharedPage();

test('an administrator adds a note and tries a question', async () => {
  const page = app();
  await signInAs(page, USERS.admin, '/crm/founder-notes');
  await settled(page);
  await expect(page.getByRole('navigation', { name: 'CRM' }).getByRole('link', { name: "Founder's notes" })).toBeVisible();
  await expect(page.getByText('How I talk to buyers').first()).toBeVisible();

  await action(page, 'Add note').click();
  const form = dialog(page, 'Add a note');
  await form.getByLabel('Title').fill('Test drives at home');
  await form.getByLabel('Note').fill('Offer a test drive at their home when they are busy.');
  await form.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Note added.')).toBeVisible();
  await expect(page.getByText('Test drives at home').first()).toBeVisible();

  await page.getByLabel('A customer writes').fill('We are five, mostly city');
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByText('Search by meaning needs OpenAI')).toBeVisible();

  await page.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(page, "Founder's notes");
});

test('a sales executive does not see the notes', async () => {
  const page = app();
  await signInAs(page, USERS.sales, '/crm/founder-notes');
  await expect(page.getByText("Only administrators can see the founder's notes")).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'CRM' }).getByRole('link', { name: "Founder's notes" })).toHaveCount(0);
});
