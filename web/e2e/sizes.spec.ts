import { open, pages, type Who, test } from './clinic.ts';
import { fitsEverySize } from './looks.ts';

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
      for (const path of part) await fitsEverySize(page, path);
    });
  }
}
