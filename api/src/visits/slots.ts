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

/** Every slot that starts and ends inside working hours. */
export function slotsOf(hours: Hour[]): Range[] {
  return hours.flatMap(({ startMinute, endMinute, slotMinutes }) => {
    const slots: Range[] = [];
    for (let start = startMinute; start + slotMinutes <= endMinute; start += slotMinutes) {
      slots.push({ start, end: start + slotMinutes });
    }
    return slots;
  });
}

/** The working hours that hold a start time, if any. */
export const hoursAt = <T extends Hour>(hours: T[], minute: number): T | undefined =>
  hours.find((hour) => hour.startMinute <= minute && minute + hour.slotMinutes <= hour.endMinute);
