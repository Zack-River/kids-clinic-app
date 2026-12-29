import { expect } from '@playwright/test';
import { open, pages, ready, type Who, test } from './clinic.ts';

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
const all = (Object.keys(pages) as Who[]).flatMap((who) => {
  const paths = pages[who];
  // The owner has the most pages, so those run in parts beside each other.
  return paths.length > 12
    ? [paths.slice(0, 11), paths.slice(11, 21), paths.slice(21)].map((part, index) => ({ who, part, index }))
    : [{ who, part: paths, index: 0 }];
});

for (const { who, part, index } of all) {
  for (const language of ['ar', 'en'] as const) {
    test(`P8-13 pages of ${who} (${index + 1}) fit every size in ${language}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const page = await open(browser, who, language);
      for (const path of part) {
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
            for (const one of document.querySelectorAll(
              'h1, h2, p, td, th, dt, dd, label, a, button, input, select, img',
            )) {
              const box = one.getBoundingClientRect();
              if (!box.width || isHidden(one)) continue;
              const name = `${one.tagName}.${one.className} "${(one.textContent ?? '').slice(0, 30)}"`;
              if (box.left < -1 || box.right > clientWidth + 1) found.push(`outside: ${name}`);
              const holder = one.closest('.card, .numbers > div, dialog')?.getBoundingClientRect();
              if (holder && (box.left < holder.left - 1 || box.right > holder.right + 1))
                found.push(`over the edge: ${name}`);
            }
            return found.slice(0, 5);
          });
          expect.soft(faults, `${path} at ${width}x${height}`).toEqual([]);
        }
      }
    });
  }
}
