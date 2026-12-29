import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useRead } from './api.ts';
import type { Named } from './lists.ts';
import type { Clinic, Module } from './types.ts';
import { general } from './words-general.ts';
import { type Word, words } from './words.ts';

export type Language = 'ar' | 'en';
const key = 'clinic-language';

interface Text {
  language: Language;
  setLanguage(language: Language): void;
  t(word: Word, values?: Record<string, string | number>): string;
  /** For a word that arrives from the server. Shows the code itself when it is unknown. */
  code(group: string, value: string | null | undefined): string;
  /** What an owner named in both languages. */
  named(row: Pick<Named, 'nameAr' | 'nameEn'> | null | undefined): string;
  /** Whether this place uses a part of the system. */
  uses(part: Module): boolean;
  day(value: string | Date): string;
  time(value: string | Date): string;
  number(value: number, digits?: number): string;
  /** Stands between several names on one line. */
  comma: string;
  age(birthDate: string): string;
  /** The clinic's calendar day at this moment. */
  today(): string;
  isPast(moment: string): boolean;
  /** The clinic's calendar day at a moment, as 2026-12-31. */
  dayOf(moment: string | Date): string;
  /** The clinic's clock at a moment, as 09:30. */
  clock(moment: string | Date): string;
  /** The moment when the clinic's clock shows this day and time. */
  moment(day: string, clock: string): string;
}

const Context = createContext<Text | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => (localStorage.getItem(key) === 'en' ? 'en' : 'ar'));
  const { data: clinic } = useRead<Clinic>('/clinic');
  const zone = clinic?.timezone ?? 'Africa/Cairo';
  const isGeneral = clinic?.patients === 'EVERYONE';
  const parts = clinic?.modules;

  useEffect(() => {
    if (clinic) document.documentElement.dataset.colour = clinic.colour;
  }, [clinic]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem(key, language);
  }, [language]);

  const text = useMemo<Text>(() => {
    // Latin digits in both languages: a dose must read the same to everyone.
    const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    const find = (word: string): string | undefined =>
      ((isGeneral && general[word as Word]) || (words as Record<string, readonly [string, string]>)[word])?.[
        language === 'ar' ? 0 : 1
      ];
    const plural = new Intl.PluralRules(language);
    const t: Text['t'] = (word, values = {}) => {
      const counted = values.n === undefined ? undefined : find(`${word}.${plural.select(Number(values.n))}`);
      return Object.entries(values).reduce(
        (line, [name, value]) => line.replaceAll(`{${name}}`, String(value)),
        counted ?? find(word) ?? word,
      );
    };
    // A plain day has no time zone. A moment is shown by the clinic's clock.
    const isDay = (value: string | Date) =>
      typeof value === 'string' && (value.length === 10 || value.endsWith('T00:00:00.000Z'));
    const dayOf = (moment: string | Date) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(moment));
    const today = () => dayOf(new Date());
    const number: Text['number'] = (value, digits = 2) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
    const clock = (moment: string | Date) =>
      new Intl.DateTimeFormat('sv-SE', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(moment));
    /** How far the clinic's clock is from the world's at a moment. */
    const ahead = (at: number) =>
      Date.parse(
        `${new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(at).replace(' ', 'T')}Z`,
      ) - at;
    return {
      language,
      setLanguage,
      t,
      code: (group, value) => (value ? (find(`${group}.${value}`) ?? value) : ''),
      named: (row) => (row ? (language === 'ar' ? row.nameAr : row.nameEn) : ''),
      uses: (part) => Boolean(parts?.includes(part)),
      dayOf,
      clock,
      moment: (day, text) => {
        const plain = Date.parse(`${day}T${text}:00Z`);
        // The second look is for a day on which the clocks change.
        return new Date(plain - ahead(plain - ahead(plain))).toISOString();
      },
      day: (value) =>
        new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: isDay(value) ? 'UTC' : zone,
        }).format(new Date(value)),
      time: (value) =>
        new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date(value)),
      number,
      comma: language === 'ar' ? '، ' : ', ',
      age: (birthDate) => {
        const [from, to] = [new Date(birthDate), new Date(`${today()}T00:00:00Z`)];
        const months =
          (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
          to.getUTCMonth() -
          from.getUTCMonth() -
          (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
        if (months < 1)
          return t('age.days', { n: Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000)) });
        if (months < 24) return t('age.months', { n: months });
        return t('age.years', { n: Math.floor(months / 12) });
      },
      today,
      isPast: (moment) => new Date(moment) < new Date(),
    };
  }, [language, zone, isGeneral, parts]);

  return <Context value={text}>{children}</Context>;
}

export function useText(): Text {
  return useContext(Context)!;
}

export function LanguageSwitch() {
  const { language, setLanguage } = useText();
  return (
    <button
      type="button"
      className="link"
      lang={language === 'ar' ? 'en' : 'ar'}
      onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
    >
      {language === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}
