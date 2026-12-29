import { latinDigits, searchable } from '../common/arabic.js';
import type { DatabaseService } from '../database/database.service.js';

type Table = 'children' | 'guardians';

/** "+yas* +ahm*": every word must start a word of the name. Null when nothing is left to look for. */
export function nameQuery(text: string): string | null {
  const words = searchable(text)
    .split(' ')
    .filter((word) => word.length > 1);
  return words.length ? words.map((word) => `+${word}*`).join(' ') : null;
}

/** The beginning of a phone as it is stored, from however much was typed. */
export function phoneStart(text: string, country: string): string | null {
  const typed = latinDigits(text).replace(/[\s()+-]/g, (sign) => (sign === '+' ? '+' : ''));
  if (!/^\+?\d{4,15}$/.test(typed)) return null;
  if (typed.startsWith('+')) return typed;
  if (typed.startsWith('00')) return `+${typed.slice(2)}`;
  return typed.startsWith('0') ? `+${country}${typed.slice(1)}` : `+${typed}`;
}

/** Ids whose name matches, through the full-text index. */
export async function idsByName(database: DatabaseService, table: Table, text: string, limit = 200): Promise<number[]> {
  const query = nameQuery(text);
  if (!query) return [];
  const rows =
    table === 'children'
      ? await database.$queryRaw<{ id: number }[]>`
          SELECT id FROM children WHERE MATCH(search_name) AGAINST (${query} IN BOOLEAN MODE) LIMIT ${limit}`
      : await database.$queryRaw<{ id: number }[]>`
          SELECT id FROM guardians WHERE MATCH(search_name) AGAINST (${query} IN BOOLEAN MODE) LIMIT ${limit}`;
  return rows.map(({ id }) => Number(id));
}
