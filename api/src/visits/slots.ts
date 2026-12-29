export interface Range {
  start: number;
  end: number;
}

interface Hour {
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
}

export const overlaps = (a: Range, b: Range): boolean => a.start < b.end && b.start < a.end;

/** Every start time inside working hours that leaves room for the visit. A long service takes several slots. */
export function slotsOf(hours: Hour[], minutes?: number): Range[] {
  return hours.flatMap(({ startMinute, endMinute, slotMinutes }) => {
    const slots: Range[] = [];
    const length = minutes ?? slotMinutes;
    for (let start = startMinute; start + length <= endMinute; start += slotMinutes) {
      slots.push({ start, end: start + length });
    }
    return slots;
  });
}

/** The working hours that hold a whole visit from a start time, if any. */
export const hoursAt = <T extends Hour>(hours: T[], minute: number, minutes?: number): T | undefined =>
  hours.find((hour) => hour.startMinute <= minute && minute + (minutes ?? hour.slotMinutes) <= hour.endMinute);
