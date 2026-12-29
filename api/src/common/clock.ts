/**
 * The database keeps UTC. A clinic day and a doctor's hours are local,
 * so these turn one into the other, through daylight saving changes too.
 */
const formats = new Map<string, Intl.DateTimeFormat>();

function parts(moment: Date, zone: string): number[] {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formats.set(zone, format);
  }
  const found = Object.fromEntries(format.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  return [found.year, found.month, found.day, found.hour, found.minute, found.second];
}

/** The clinic's calendar day at a moment, such as 2026-07-01. */
export function localDay(moment: Date, zone: string): string {
  const [year, month, date] = parts(moment, zone);
  return `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
}

export function localMinute(moment: Date, zone: string): number {
  const [, , , hour, minute] = parts(moment, zone);
  return hour * 60 + minute;
}

/** The moment when the clinic's clock shows that minute of that day. */
export function momentAt(dayText: string, minute: number, zone: string): Date {
  const wanted = Date.parse(`${dayText}T00:00:00Z`) + minute * 60_000;
  const offset = (at: number) => {
    const [year, month, date, hour, min, second] = parts(new Date(at), zone);
    return Date.UTC(year, month - 1, date, hour, min, second) - at;
  };
  const first = wanted - offset(wanted);
  return new Date(wanted - offset(first));
}

/** The two moments a clinic day lies between. */
export function dayBounds(dayText: string, zone: string): { from: Date; to: Date } {
  return { from: momentAt(dayText, 0, zone), to: momentAt(addDays(dayText, 1), 0, zone) };
}

export function addDays(dayText: string, days: number): string {
  return new Date(Date.parse(`${dayText}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Sunday is 0. */
export const weekday = (dayText: string): number => new Date(`${dayText}T00:00:00Z`).getUTCDay();

export const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

export const daysBetween = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / 86_400_000);
