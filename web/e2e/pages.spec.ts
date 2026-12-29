import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, pages, ready, type Who } from './clinic.ts';

for (const who of Object.keys(pages) as Who[]) {
  test(`P8-08 P8-09 P8-10 each page of ${who} fits, is accessible and says it is a demo`, async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await open(browser, who, 'ar');
    const faults: string[] = [];
    page.on('pageerror', (error) => faults.push(`${page.url()}: ${error.message}`));

    for (const path of pages[who]) {
      await ready(page, path);
      if (!path.startsWith('/verify')) expect.soft(new URL(page.url()).pathname, 'stays on the page').toBe(path);
      await expect.soft(page.locator('.demo-bar'), path).toContainText('ليست نصيحة طبية');

      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect.soft(extra, `${path} scrolls sideways`).toBeLessThanOrEqual(0);

      const cut = await page.locator('svg text').evaluateAll((texts) =>
        (texts as SVGTextElement[])
          .filter((text) => {
            const [own, whole] = [text.getBoundingClientRect(), text.ownerSVGElement!.getBoundingClientRect()];
            return own.left < whole.left - 1 || own.right > whole.right + 1;
          })
          .map((text) => text.textContent),
      );
      expect.soft(cut, `${path} cuts words in a chart`).toEqual([]);

      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      const serious = violations
        .filter(({ impact }) => impact === 'serious' || impact === 'critical')
        .map(({ id, nodes }) => `${path} ${id}: ${nodes[0].html.slice(0, 120)}`);
      expect.soft(serious).toEqual([]);
    }
    expect(faults).toEqual([]);
  });
}
