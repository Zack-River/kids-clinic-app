import { expect } from '@playwright/test';
import { open, ready, test } from './clinic.ts';

test('P8-14 a round of feeding runs by keyboard, pauses, ends and keeps the best result', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  await page.clock.install();
  await ready(page, '/play');
  const field = page.getByRole('application', { name: 'Feed the giraffe' });
  const place = async () =>
    Number(/translate\(([\d.-]+)/.exec((await field.locator('.eater').getAttribute('transform'))!)![1]);
  const middle = await place();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(field).toBeFocused();
  await page.keyboard.down('ArrowRight');
  await page.clock.runFor(400);
  await page.keyboard.up('ArrowRight');
  expect(await place()).toBeGreaterThan(middle + 60);

  await page.getByRole('button', { name: 'Pause' }).click();
  const time = page.locator('.feed-top span').filter({ hasText: 'Time' }).locator('b');
  const left = await time.innerText();
  await page.clock.runFor(3000);
  expect(await time.innerText()).toBe(left);
  await page.getByRole('button', { name: 'Go on' }).click();

  // Follow whatever is lowest, unless it is a chilli, which nobody can tell from here: some points come either way.
  const box = (await field.boundingBox())!;
  for (let turn = 0; turn < 48; turn++) {
    await page.mouse.move(box.x + box.width * (0.1 + 0.8 * ((turn % 8) / 7)), box.y + box.height / 2);
    await page.clock.runFor(1000);
  }
  await expect(page.getByText(/^Time is up! Your points: \d+$/)).toBeVisible();
  await expect(time).toHaveText('0');
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(time).toHaveText(/^4[45]$/);
});

test('P8-14 the giraffe follows a finger', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await ready(page, '/play');
  await page.getByRole('button', { name: 'ابدأ اللعب' }).tap();
  const field = page.getByRole('application');
  const box = (await field.boundingBox())!;
  const eater = field.locator('.eater');
  await page.touchscreen.tap(box.x + box.width * 0.85, box.y + 60);
  await expect.poll(async () => (await eater.boundingBox())!.x).toBeGreaterThan(box.x + box.width / 2);
  await page.touchscreen.tap(box.x + box.width * 0.15, box.y + 60);
  await expect.poll(async () => (await eater.boundingBox())!.x).toBeLessThan(box.x + box.width / 4);
});

test('P8-14 all pairs can be found by keyboard, and the next round is larger', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  await ready(page, '/play/pairs');
  const cards = page.locator('.flip');
  await expect(cards).toHaveCount(12);
  const turn = async (index: number) => {
    await cards.nth(index).focus();
    await page.keyboard.press('Enter');
  };
  const nameOf = async (index: number) => (await cards.nth(index).getAttribute('aria-label'))!.split(': ')[1];
  // Look at every card once, two at a time, then turn over each pair that is left.
  const places = new Map<string, number[]>();
  for (let index = 0; index < 12; index++) {
    await turn(index);
    await expect(cards.nth(index)).toHaveClass(/open/);
    const name = await nameOf(index);
    places.set(name, [...(places.get(name) ?? []), index]);
  }
  expect(places.size).toBe(6);
  await expect(page.locator('.flip.open:not(.found)')).toHaveCount(0);
  for (const [one, two] of places.values()) {
    if (/found/.test((await cards.nth(one).getAttribute('class'))!)) continue;
    await turn(one);
    await turn(two);
    await expect(cards.nth(two)).toHaveClass(/found/);
  }
  await expect(page.getByText('Well done! You found them all.')).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(cards).toHaveCount(16);
});

test('P8-14 the page says how many wait before a number, then calls the family', async ({ browser }) => {
  const page = await open(browser, 'VISITOR');
  const board = (now: number[], waiting: number[]) => {
    const row = (number: number) => ({ number, doctor: 'Dr. Test' });
    return `data: ${JSON.stringify({ day: '2026-01-01', now: now.map(row), waiting: waiting.map(row) })}\n\n`;
  };
  let body = board([4], [5, 6, 7]);
  // The browser asks again after each answer, as it does after a lost connection.
  await page.route('**/api/queue/live', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: `retry: 200\n${body}` }),
  );
  await ready(page, '/play');
  await page.getByLabel('Your number').fill('7');
  await expect(page.getByText('2 children before you for the same doctor')).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  body = board([5], [7]);
  await expect(page.getByText('You are next. Get ready')).toBeVisible();
  body = board([7], []);
  const call = page.getByRole('dialog', { name: 'It is your turn! Please go in' });
  await expect(call).toContainText('7');
  await call.getByRole('button', { name: 'We are coming' }).click();
  await expect(call).toHaveCount(0);
  await page.getByLabel('Your number').fill('99');
  await expect(page.getByText('This number is not waiting now.')).toBeVisible();
});
