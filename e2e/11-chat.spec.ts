import { expect, test } from '@playwright/test';
import { action, expectNoHorizontalScroll, settled, sharedPage, signInAs, USERS } from './support';

/** The chat panel: tabs by role, sending, errors. The API has no AI key here (start-api.mjs), so answers are faked in the browser. */

const app = sharedPage();

const conversation = { id: 'CNV-1', agentId: 'sales', agentName: 'Sales Assistant', channel: 'erp', status: 'active', title: 'Q', messageCount: 2 };
const turn = (text: string) => ({ success: true, data: { conversation, reply: { id: 'MSG-002', role: 'assistant', text, at: '2026-12-08T10:00:00.000Z' } } });

test('tabs follow the role; without a key the panel says so and keeps the question', async () => {
  const page = app();
  await signInAs(page, USERS.sales);
  await action(page, 'Open chat').click();
  const panel = page.getByRole('dialog', { name: 'Assistant' });
  await expect(panel.getByText('Sales assistant')).toBeVisible();
  await expect(panel.getByRole('tab')).toHaveCount(0); // one topic only
  await panel.getByRole('button', { name: 'Which sedans are in stock?' }).click();
  await expect(panel.getByRole('alert')).toContainText('not set up');
  await expect(panel.getByText('Which sedans are in stock?')).toBeVisible();

  // Asking something else keeps the question that failed.
  await panel.getByRole('textbox', { name: 'Message' }).fill('Any hatchbacks?');
  await panel.getByRole('button', { name: 'Send' }).click();
  await expect(panel.getByText('Any hatchbacks?')).toBeVisible();
  await expect(panel.getByText('Which sedans are in stock?')).toBeVisible();
  await expect(panel.getByText('Not answered')).toHaveCount(1);

  await page.route('**/api/ai/conversations', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 201, json: turn('Two kinds are.') }) : route.fallback()));
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.getByText('Two kinds are.')).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);

  await page.route('**/api/ai/conversations/CNV-1/messages', (route) => route.fulfill({ status: 201, json: turn('The VX.') }));
  await panel.getByRole('textbox', { name: 'Message' }).fill('Which has more?');
  await panel.getByRole('button', { name: 'Send' }).click();
  await expect(panel.getByText('The VX.')).toBeVisible();
  await expect(panel.getByText('Two kinds are.')).toBeVisible();

  // The conversation is gone in the API: the next message starts a new one, under the earlier messages.
  await page.route('**/api/ai/conversations/CNV-1/messages', (route) => route.fulfill({ status: 404, json: { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } } }));
  await page.route('**/api/ai/conversations', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 201, json: turn('Ten SUVs.') }) : route.fallback()));
  await panel.getByRole('textbox', { name: 'Message' }).fill('And SUVs?');
  await panel.getByRole('button', { name: 'Send' }).click();
  for (const text of ['Ten SUVs.', 'The VX.', 'New conversation.']) await expect(panel.getByText(text)).toBeVisible();
  await page.unrouteAll();
});

test('administrators get all three topics; it fits a phone; inventory managers have no chat', async () => {
  const page = app();
  await page.setViewportSize({ width: 375, height: 800 });
  await signInAs(page, USERS.admin);
  await action(page, 'Open chat').click();
  await expect(page.getByRole('dialog', { name: 'Assistant' }).getByRole('tab')).toHaveText(['Sales', 'Finance', 'Admin']);
  await expectNoHorizontalScroll(page, 'chat');
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, USERS.inventory);
  await settled(page);
  await expect(action(page, 'Open chat')).toHaveCount(0);
});
