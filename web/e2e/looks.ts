import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { ready } from './clinic.ts';

/** One page: a single heading that is also its title, nothing cut off, and nothing that a screen reader trips over. */
export async function looksRight(page: Page, path: string): Promise<void> {
  await ready(page, path);
  if (!path.startsWith('/verify')) expect.soft(new URL(page.url()).pathname, 'stays on the page').toBe(path);
  await expect.soft(page.locator('h1'), path).toHaveCount(1);
  expect.soft(await page.title(), path).toBe(await page.locator('h1').innerText());

  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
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
  expect.soft(await seriousFaults(page), path).toEqual([]);
}

export async function seriousFaults(page: Page, inside?: string): Promise<string[]> {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  const { violations } = await (inside ? builder.include(inside) : builder).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes[0].html.slice(0, 120)}`);
}

/** Small and large phones, one on its side, tablets both ways, and screens up to a large monitor. */
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [600, 960],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
];

/** Opens a page once and looks at it in every size. */
export async function fitsEverySize(page: Page, path: string): Promise<void> {
  await page.setViewportSize({ width: 360, height: 740 });
  await ready(page, path);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    // Two frames: one for the page, one for the charts that measure themselves.
    const faults = await page.evaluate(async () => {
      for (let frame = 0; frame < 2; frame++) await new Promise((done) => requestAnimationFrame(done));
      const found: string[] = [];
      const { scrollWidth, clientWidth } = document.documentElement;
      if (scrollWidth > clientWidth) found.push(`scrolls sideways by ${scrollWidth - clientWidth}`);
      const isHidden = (one: Element) => one.closest('.tabs, .giraffe, .meadow, thead, .skip') !== null;
      for (const one of document.querySelectorAll('h1, h2, p, td, th, dt, dd, label, a, button, input, select, img')) {
        const box = one.getBoundingClientRect();
        if (!box.width || isHidden(one)) continue;
        const name = `${one.tagName}.${one.className} "${(one.textContent ?? '').slice(0, 30)}"`;
        if (box.left < -1 || box.right > clientWidth + 1) found.push(`outside: ${name}`);
        const holder = one.closest('.card, .bed, .numbers > div, dialog')?.getBoundingClientRect();
        if (holder && (box.left < holder.left - 1 || box.right > holder.right + 1))
          found.push(`over the edge: ${name}`);
      }
      return found.slice(0, 5);
    });
    expect.soft(faults, `${path} at ${width}x${height}`).toEqual([]);
  }
}
