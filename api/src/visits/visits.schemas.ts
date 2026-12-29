import { z } from 'zod';
import { id, optionalText, queryId, text, version } from '../common/input.js';

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const dayText = z.iso.date();
const type = z.enum(['ROUTINE', 'FOLLOW_UP', 'EMERGENCY', 'VACCINATION']);
const fee = z.number().min(0).max(100_000).multipleOf(0.01);

export const Booking = z.object({
  patientId: id,
  doctorId: id,
  type: type.default('ROUTINE'),
  startsAt: moment,
  note: optionalText(500),
  fee: fee.optional(),
  /** Sets the price, the length and the department. */
  serviceId: id.nullish(),
  departmentId: id.nullish(),
  /** Beside a time that is taken already, for staff only. */
  isExtra: z.boolean().optional(),
});
export type Booking = z.infer<typeof Booking>;

export const WalkIn = Booking.omit({ startsAt: true, isExtra: true });
export type WalkIn = z.infer<typeof WalkIn>;

export const Move = z.object({ startsAt: moment, doctorId: id.optional(), version });
export type Move = z.infer<typeof Move>;

/** New times on the same day, for several families at once. */
export const MoveAll = z.object({
  moves: z
    .array(z.object({ visitId: id, startsAt: moment, version }))
    .min(1)
    .max(60)
    .refine((moves) => new Set(moves.map(({ visitId }) => visitId)).size === moves.length, 'repeated'),
});
export type MoveAll = z.infer<typeof MoveAll>;

export const Step = z.object({
  to: z.enum(['SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
  reason: text(255).optional(),
  version,
});
export type Step = z.infer<typeof Step>;

export const DayFilter = z.object({
  day: dayText.optional(),
  doctorId: queryId.optional(),
  departmentId: queryId.optional(),
});
export type DayFilter = z.infer<typeof DayFilter>;
export const FreeFilter = z.object({ day: dayText, serviceId: queryId.optional() });
export type FreeFilter = z.infer<typeof FreeFilter>;

const minute = z.number().int().min(0).max(1440);
export const Hours = z.object({
  hours: z
    .array(
      z
        .object({
          weekday: z.number().int().min(0).max(6),
          startMinute: minute,
          endMinute: minute,
          slotMinutes: z.number().int().min(5).max(120),
        })
        .refine((value) => value.startMinute < value.endMinute, { message: 'ends_before_start', path: ['endMinute'] }),
    )
    .max(21),
});
export type Hours = z.infer<typeof Hours>;

export const Absence = z
  .object({ startsOn: dayText, endsOn: dayText, reason: optionalText(255) })
  .refine((value) => value.startsOn <= value.endsOn, { message: 'ends_before_start', path: ['endsOn'] });
export type Absence = z.infer<typeof Absence>;

const measure = (min: number, max: number, step: number) => z.number().min(min).max(max).multipleOf(step).nullish();
/** Wide limits: they catch a slipped decimal point, not an unusual patient. */
export const MeasurementInput = z
  .object({
    weightKg: measure(0.3, 300, 0.01),
    heightCm: measure(20, 230, 0.1),
    headCm: measure(15, 70, 0.1),
    temperatureC: measure(25, 45, 0.1),
    version: version.optional(),
  })
  .refine((value) => [value.weightKg, value.heightCm, value.headCm, value.temperatureC].some((part) => part != null), {
    message: 'nothing_measured',
    path: ['weightKg'],
  });
export type MeasurementInput = z.infer<typeof MeasurementInput>;
