import { expect } from '@playwright/test';
import { open, pages, ready, type Who, test } from './clinic.ts';
import { looksRight, seriousFaults } from './looks.ts';

for (const who of Object.keys(pages) as Who[]) {
  test(`P8-08 P8-09 P8-10 P16-24 each page of ${who} fits, is accessible and has one heading`, async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await open(browser, who, 'ar');
    const faults: string[] = [];
    page.on('pageerror', (error) => faults.push(`${page.url()}: ${error.message}`));
    page.on('response', (answer) => {
      if ([404, 405].includes(answer.status()) && answer.url().includes('/api/') && !answer.url().includes('/verify/'))
        faults.push(`${page.url()}: ${answer.url()} is missing`);
    });

    for (const path of pages[who]) {
      await looksRight(page, path);
    }
    expect(faults).toEqual([]);
  });
}

test('P8-09 a window opened from the coloured heading keeps its own readable buttons', async ({ browser }) => {
  const page = await open(browser, 'RECEPTION');
  for (const [path, name] of [
    ['/today', 'Book a visit'],
    ['/patients', 'Register a child'],
  ]) {
    await ready(page, path);
    await page.getByRole('button', { name, exact: true }).click();
    const box = page.getByRole('dialog');
    await expect(box).toBeVisible();
    expect(await seriousFaults(page, 'dialog[open]')).toEqual([]);
    const close = box.getByRole('button', { name: 'Close' });
    expect(await close.evaluate((button) => getComputedStyle(button).color)).toBe('rgb(13, 92, 87)');
    await close.click();
    await expect(box).toBeHidden();
  }
});
