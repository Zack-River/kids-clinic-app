import { expect, type Page } from '@playwright/test';
import { open, ready, test } from './clinic.ts';

const ticket = {
  key: '1.AAAAAAAAAAAAAAAAAAAAAA',
  number: 12,
  doctor: 'د. ليلى منصور',
  status: 'CHECKED_IN',
  before: 3,
  turn: { from: '2026-03-02T15:00:00.000Z', likely: '2026-03-02T15:10:00.000Z', to: '2026-03-02T15:25:00.000Z' },
  backBy: '2026-03-02T14:45:00.000Z',
  picture: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=',
};
const found = {
  children: [
    { pass: 'one', name: 'ليان', visit: null },
    {
      pass: 'two',
      name: 'ياسين',
      visit: { startsAt: ticket.turn.from, doctor: ticket.doctor, isHere: false, opensAt: '2026-03-02T14:00:00.000Z' },
    },
  ],
  doctors: [
    { id: 3, name: 'د. ليلى منصور', wait: 20, isFull: false },
    { id: 1, name: 'د. سلمى الشريف', wait: 90, isFull: true },
  ],
};
const say = async (page: Page, phone: string) => {
  await page.getByRole('button', { name: 'Check in or take a turn' }).click();
  await page.getByLabel('The phone number the clinic has').fill(phone);
  await page.getByLabel('Day of birth').selectOption('17');
  await page.getByLabel('Month of birth').selectOption('5');
  await page.getByLabel('Year of birth').selectOption({ index: 3 });
  await page.getByRole('button', { name: 'Next' }).click();
};

test('P11-08 a family takes a turn at the entrance and gets a number and a link', async ({ browser }) => {
  const page = await open(browser, 'GATE');
  await page.route('**/api/gate/find', (route) => route.fulfill({ json: found }));
  let sent: unknown;
  await page.route('**/api/gate/arrive', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: ticket });
  });
  await ready(page, '/gate');
  await say(page, '01001234567');
  await expect(page.getByRole('region', { name: 'ياسين' }).getByRole('button', { name: 'We are here' })).toBeVisible();
  await expect(page.getByRole('button', { name: /سلمى/ })).toBeDisabled();
  await page.getByRole('button', { name: /ليلى/ }).click();
  expect(sent).toEqual({ pass: 'one', doctorId: 3 });
  await expect(page.getByText('12', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Scan this and follow your turn on your phone' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Check in or take a turn' })).toBeVisible();
});

test('P11-08 the entrance screen forgets a family that walks away', async ({ browser }) => {
  const page = await open(browser, 'GATE');
  await page.clock.install();
  await page.route('**/api/gate/find', (route) => route.fulfill({ json: found }));
  await ready(page, '/gate');
  await say(page, '01001234567');
  await expect(page.getByRole('heading', { name: 'ياسين' })).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByRole('heading', { name: 'ياسين' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check in or take a turn' })).toBeVisible();
});

test('P11-02 the entrance screen marks what is missing and names no family', async ({ browser }) => {
  const page = await open(browser, 'GATE');
  await ready(page, '/gate');
  await page.getByRole('button', { name: 'Check in or take a turn' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByLabel('Day of birth')).toHaveAttribute('aria-invalid', 'true');
  await page.reload();
  await say(page, '01000000001');
  await expect(page.getByRole('alert')).toContainText('We found no child');
});

test('P11-07 a new family calls reception, who answers from the page of today', async ({ browser }, { project }) => {
  // Both sizes share one clinic, so each uses its own button.
  const [press, line] =
    project.name === 'phone' ? ['We need help', 'A family needs help'] : ['This is our first visit', 'A new family'];
  const desk = await open(browser, 'RECEPTION');
  await ready(desk, '/today');
  const gate = await open(browser, 'GATE');
  await ready(gate, '/gate');
  await gate.getByRole('button', { name: press }).click();
  await expect(gate.getByText('Reception has been told')).toBeVisible();
  const call = desk.getByRole('listitem').filter({ hasText: line });
  await expect(call).toBeVisible();
  await call.getByRole('button', { name: 'I will help' }).click();
  await expect(call).toHaveCount(0);
});

test('P11-08 the private page follows the turn and calls the family', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  let now: object = ticket;
  await page.route('**/api/turns/*', (route) => route.fulfill({ json: now }));
  await page.clock.install();
  for (const width of [320, 390, 768, 1280, 2560]) {
    await page.setViewportSize({ width, height: 800 });
    await ready(page, `/turn/${ticket.key}`);
    await expect(page.getByText('3 children before you for the same doctor')).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, `at ${width}`).toBeLessThanOrEqual(0);
  }
  await expect(page.getByText(/You can step out, and please be back by/)).toBeVisible();
  now = { ...ticket, status: 'WITH_DOCTOR', before: 0, turn: null, backBy: null };
  await page.clock.runFor(31_000);
  await expect(page.getByRole('dialog', { name: 'It is your turn! Please go in' })).toBeVisible();
  await page.getByRole('button', { name: 'We are coming' }).click();
  now = { ...ticket, status: 'COMPLETED', before: 0, turn: null, backBy: null };
  await page.clock.runFor(31_000);
  await expect(page.getByText('The visit is over. Get well soon!')).toBeVisible();
});

test('P11-08 a scanned code leads through sign-in and back to check in', async ({ browser }) => {
  const stranger = await open(browser, 'VISITOR');
  await stranger.route('**/api/portal/sign-in', (route) => route.fulfill({ status: 204 }));
  await stranger.goto('/parent/arrive/1.2.AAAAAAAAAAAAAAAA');
  await expect(stranger).toHaveURL(/\/parent\/sign-in/);

  const parent = await open(browser, 'PARENT');
  await parent.route('**/api/portal/arrival*', (route) => route.fulfill({ json: found }));
  await parent.route('**/api/portal/arrive', (route) => route.fulfill({ status: 201, json: ticket }));
  await parent.route('**/api/turns/*', (route) => route.fulfill({ json: ticket }));
  await ready(parent, '/parent/arrive/1.2.AAAAAAAAAAAAAAAA');
  await parent.getByRole('region', { name: 'ياسين' }).getByRole('button', { name: 'We are here' }).click();
  await expect(parent).toHaveURL(new RegExp(`/turn/${ticket.key}`));
});

test('P11-01 a device that is no entrance screen says so, and settings list the ones that are', async ({ browser }) => {
  const visitor = await open(browser, 'VISITOR');
  await ready(visitor, '/gate');
  await expect(visitor.getByText('This device is not an entrance screen')).toBeVisible();
  const owner = await open(browser, 'OWNER');
  await ready(owner, '/settings');
  await expect(owner.getByRole('table', { name: 'Entrance screens' })).toContainText('Main door');
});
