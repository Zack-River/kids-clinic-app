import { mkdirSync, writeFileSync } from 'node:fs';
import { open, ready, test } from '../clinic.ts';
import { clinic, hospital, reader } from './pages.ts';

/** Photographs every page into docs/pages: sh scripts/pictures.sh. The page docs/SCREENS.md is written from the same list. */
const folder = '../docs/pages';
mkdirSync(folder, { recursive: true });

for (const picture of (process.env.HOSPITAL ? hospital : clinic).flatMap(([, pictures]) => pictures)) {
  const { file, who, path, before, then, phone, arabic } = picture;
  test(file, async ({ browser }) => {
    const page = await open(browser, who, arabic ? 'ar' : 'en');
    const width = phone ? 390 : 1280;
    await page.setViewportSize({ width, height: 800 });
    await before?.(page, async (other) => (await open(browser, other)).request);
    await ready(page, typeof path === 'string' ? path : await path(reader(page.request)));
    await then?.(page);
    await page.waitForLoadState('networkidle');
    // The whole page, unless it is a very long list.
    if (!then) {
      const tall = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height: Math.min(Math.max(tall, 600), phone ? 1700 : 1500) });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    // The browser writes WebP itself: a third of the size, on a page of its own that allows it.
    const blank = await page.context().newPage();
    const webp = await blank.evaluate(
      async (data) => {
        const image = new Image();
        image.src = data;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', 0.86).split(',')[1];
      },
      `data:image/png;base64,${png.toString('base64')}`,
    );
    writeFileSync(`${folder}/${file}.webp`, Buffer.from(webp, 'base64'));
  });
}
