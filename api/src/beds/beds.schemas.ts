import { z } from 'zod';
import { id, optionalText, queryId, text, version } from '../common/input.js';

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const roomKind = z.enum(['WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION']);

export const AdmissionInput = z
  .object({
    patientId: id,
    departmentId: id,
    doctorId: id,
    kind: z.enum(['PLANNED', 'EMERGENCY']).default('PLANNED'),
    reason: text(500),
    roomKind: roomKind.default('WARD'),
    priority: z.number().int().min(1).max(5).default(3),
    expectedFrom: moment,
    expectedTo: moment,
    weightKg: z.number().min(0.3).max(400).multipleOf(0.01).nullish(),
  })
  .refine((value) => value.expectedFrom < value.expectedTo, { message: 'ends_before_start', path: ['expectedTo'] });
export type AdmissionInput = z.infer<typeof AdmissionInput>;

export const AdmissionUpdate = z
  .object({
    doctorId: id,
    reason: text(500),
    roomKind,
    priority: z.number().int().min(1).max(5),
    expectedTo: moment,
    weightKg: z.number().min(0.3).max(400).multipleOf(0.01),
  })
  .partial()
  .extend({ version });
export type AdmissionUpdate = z.infer<typeof AdmissionUpdate>;

export const AdmissionFilter = z.object({
  status: z.enum(['WAITING', 'ADMITTED', 'DISCHARGED', 'CANCELLED']).default('ADMITTED'),
  departmentId: queryId.optional(),
  patientId: queryId.optional(),
  before: queryId.optional(),
  size: z.coerce.number().int().min(1).max(200).default(100),
});
export type AdmissionFilter = z.infer<typeof AdmissionFilter>;

/** Said by someone who was warned that the bed may carry a disease. */
const despiteRisk = z.boolean().default(false);
export const BedChoice = z.object({ bedId: id, version, despiteRisk });
export type BedChoice = z.infer<typeof BedChoice>;
export const AdmitInput = z.object({ bedId: id.optional(), version, despiteRisk });
export type AdmitInput = z.infer<typeof AdmitInput>;
export const BedPlan = z.object({
  choices: z
    .array(BedChoice.extend({ admissionId: id }))
    .min(1)
    .max(100),
});
export type BedPlan = z.infer<typeof BedPlan>;

export const Discharge = z.object({
  outcome: z.enum(['HOME', 'TRANSFERRED', 'AGAINST_ADVICE', 'DIED']),
  summary: text(10_000),
  version,
});
export type Discharge = z.infer<typeof Discharge>;
export const CancelAdmission = z.object({ reason: text(255), version });
export type CancelAdmission = z.infer<typeof CancelAdmission>;
export const BedStateInput = z.object({
  state: z.enum(['READY', 'CLEANING', 'REPAIR', 'BROKEN', 'REMOVED']),
  /** Fully disinfected just now, so nothing of an earlier patient is left. */
  disinfected: z.boolean().default(false),
});
export type BedStateInput = z.infer<typeof BedStateInput>;
export const WardFilter = z.object({ departmentId: queryId.optional() });
export type WardFilter = z.infer<typeof WardFilter>;
export const MapFilter = WardFilter.extend({ roomId: queryId.optional() });
export type MapFilter = z.infer<typeof MapFilter>;
export const RisksFilter = MapFilter.extend({ admissionId: queryId.optional() });
export type RisksFilter = z.infer<typeof RisksFilter>;

const whole = (min: number, max: number) => z.number().int().min(min).max(max);
export const SignsInput = z.object({
  respiration: whole(0, 120),
  oxygen: whole(0, 100),
  onOxygen: z.boolean().default(false),
  systolic: whole(0, 350),
  diastolic: whole(0, 250).nullish(),
  pulse: whole(0, 350),
  consciousness: z.enum(['ALERT', 'CONFUSED', 'VOICE', 'PAIN', 'UNRESPONSIVE']).default('ALERT'),
  temperatureC: z.number().min(20).max(46).multipleOf(0.1),
  pain: whole(0, 10).nullish(),
});
export type SignsInput = z.infer<typeof SignsInput>;

export const NoteText = z.object({ note: text(10_000) });
export type NoteText = z.infer<typeof NoteText>;

export const OrderInput = z.object({
  medicineId: id,
  amountPerDose: z.number().positive().max(10_000).multipleOf(0.001),
  everyHours: z
    .number()
    .int()
    .refine((hours) => [1, 2, 3, 4, 6, 8, 12, 24].includes(hours), 'invalid_value'),
  days: whole(1, 60),
  startsAt: moment.optional(),
  instructions: optionalText(255),
  overrideReason: optionalText(255),
});
export type OrderInput = z.infer<typeof OrderInput>;
export const StopOrder = z.object({ reason: text(255) });
export type StopOrder = z.infer<typeof StopOrder>;
export const DoseInput = z
  .object({ dueAt: moment, state: z.enum(['GIVEN', 'REFUSED', 'HELD']).default('GIVEN'), note: optionalText(255) })
  .refine(({ state, note }) => state === 'GIVEN' || note, { message: 'needed', path: ['note'] });
export type DoseInput = z.infer<typeof DoseInput>;
