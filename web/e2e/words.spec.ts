import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { words } from '../src/lib/words.ts';

const code = readdirSync('../api/src', { recursive: true, encoding: 'utf8' })
  .filter((path) => path.endsWith('.ts') && !path.includes('generated') && !path.includes('dummy'))
  .map((path) => readFileSync(`../api/src/${path}`, 'utf8'))
  .join('\n');
const found = (pattern: RegExp) => [...new Set([...code.matchAll(pattern)].map(([, one]) => one))];
const without = (group: string, codes: string[]) => codes.filter((one) => !(`${group}.${one}` in words));

test('P8-01 every refusal the server can give has words in both languages', () => {
  const refusals = found(/(?:Problem|forbidden)\(\s*'([a-z_]+)'/g);
  expect(refusals.length).toBeGreaterThan(50);
  expect(without('error', refusals)).toEqual([]);
  expect(without('field', found(/422, \{ \w+: '([a-z_]+)'/g))).toEqual([]);
  expect(without('field', found(/message: '([a-z_]+)'/g))).toEqual([]);
  expect(without('action', found(/action:\s*'([a-z_]+)'/g))).toEqual([]);
});

test('P8-01 no word is empty, and both languages name the same values', () => {
  for (const [word, [arabic, english]] of Object.entries(words)) {
    expect([word, arabic.trim() !== '', english.trim() !== '']).toEqual([word, true, true]);
    const values = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    if (!/\.(one|two|few)$/.test(word)) expect([word, values(arabic)]).toEqual([word, values(english)]);
  }
});
