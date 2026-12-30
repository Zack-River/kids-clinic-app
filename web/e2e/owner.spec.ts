import { expect } from '@playwright/test';
import { open, ready, test } from './clinic.ts';

test('P8-15 the owner changes the period and reads doctors, debts and the team', async ({ browser }) => {
  const page = await open(browser, 'OWNER');
  await ready(page, '/dashboard');
  await expect(page.getByText(/^Compared with /)).toBeVisible();
  const note = await page.getByText(/^Compared with /).innerText();
  await page.getByRole('combobox', { name: /^Period/ }).selectOption({ label: 'Last 7 days' });
  await expect(page.getByText(/^Compared with /)).not.toHaveText(note);

  const tabs = page.getByRole('navigation', { name: 'Dashboard' });
  // The clinic collects more than visits bring in, so only the doctors' page speaks of visits.
  await expect(page.getByText('Collected from patients')).toBeVisible();
  await expect(page.getByText('Income from visits')).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Doctors' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'د. ليلى منصور' })).toHaveCount(1);
  await expect(page.getByRole('columnheader', { name: 'Income from visits' })).toBeVisible();
  await tabs.getByRole('link', { name: 'Unpaid' }).click();
  await expect(page.getByText('Still owed')).toBeVisible();
  await tabs.getByRole('link', { name: 'Team' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Reception' })).toHaveCount(1);
});

test('P8-15 a manager does not see the switch for refunds, and an owner signs someone out', async ({ browser }) => {
  const manager = await open(browser, 'MANAGER');
  await ready(manager, '/settings');
  await expect(manager.getByLabel('Parents can ask for a visit from home')).toBeChecked();
  await expect(manager.getByLabel('Reception can give money back')).toHaveCount(0);

  const owner = await open(browser, 'OWNER');
  await ready(owner, '/settings');
  await expect(owner.getByLabel('Reception can give money back')).toBeChecked();
  await ready(owner, '/staff');
  // The answer is made up here, because the other tests still use that person's session.
  let asked = '';
  await owner.route('**/api/staff/*/sign-out', (route) => {
    asked = route.request().method();
    return route.fulfill({ status: 204 });
  });
  await owner
    .getByRole('row')
    .filter({ hasText: 'Reception' })
    .getByRole('button', { name: 'Sign out everywhere' })
    .click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(owner.getByRole('dialog')).toHaveCount(0);
  expect(asked).toBe('POST');
});

test('P8-15 parents see that booking is closed, and the message of the clinic', async ({ browser }) => {
  const page = await open(browser, 'PARENT');
  await page.route('**/api/clinic', async (route) => {
    const answer = await route.fetch();
    const clinic = (await answer.json()) as object;
    await route.fulfill({ json: { ...clinic, bookingOpen: false, notice: 'Closed for the feast' } });
  });
  await ready(page, '/parent/patients/1');
  await expect(page.getByText('Closed for the feast')).toBeVisible();
  await expect(page.getByText('Booking from home is closed for now.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask for a visit' })).toHaveCount(0);
});
