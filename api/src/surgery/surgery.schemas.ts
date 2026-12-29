import { z } from 'zod';
import { id, optionalText, queryId, text, version } from '../common/input.js';
import { stepOf } from './checklist.js';

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const dayText = z.iso.date();

const team = z
  .array(z.object({ userId: id, part: z.enum(['ASSISTANT', 'ANAESTHETIST', 'NURSE']) }))
  .max(20)
  .refine((members) => new Set(members.map(({ userId }) => userId)).size === members.length, 'repeated');

export const SurgeryInput = z.object({
  patientId: id,
  admissionId: id.nullish(),
  procedureId: id,
  surgeonId: id,
  side: z.enum(['NONE', 'LEFT', 'RIGHT', 'BOTH']).default('NONE'),
  urgency: z.enum(['PLANNED', 'URGENT', 'EMERGENCY']).default('PLANNED'),
  wantedBy: dayText.transform((value) => new Date(value)),
  minutes: z.number().int().min(5).max(1440).optional(),
  note: optionalText(1000),
  team: team.default([]),
});
export type SurgeryInput = z.infer<typeof SurgeryInput>;

export const TeamInput = z.object({ team, version });
export type TeamInput = z.infer<typeof TeamInput>;

export const SurgeryFilter = z.object({
  day: dayText.optional(),
  status: z.enum(['REQUESTED', 'SCHEDULED', 'IN_THEATRE', 'RECOVERY', 'COMPLETED', 'CANCELLED']).optional(),
  patientId: queryId.optional(),
});
export type SurgeryFilter = z.infer<typeof SurgeryFilter>;

const place = { theatreId: id, startsAt: moment, version };
export const PlaceInput = z.object({ ...place, minutes: z.number().int().min(5).max(1440).optional() });
export type PlaceInput = z.infer<typeof PlaceInput>;
export const PlanFilter = z.object({
  from: dayText.optional(),
  days: z.coerce.number().int().min(1).max(14).default(5),
});
export type PlanFilter = z.infer<typeof PlanFilter>;
export const PlanChoice = z.object({
  choices: z
    .array(z.object({ surgeryId: id, minutes: z.number().int().min(5).max(1440), ...place }))
    .min(1)
    .max(200),
});
export type PlanChoice = z.infer<typeof PlanChoice>;

export const CheckItems = z.object({
  items: z
    .array(z.string().refine((item) => stepOf.has(item), 'invalid_value'))
    .min(1)
    .max(20),
});
export type CheckItems = z.infer<typeof CheckItems>;

export const SurgeryStep = z.object({
  to: z.enum(['REQUESTED', 'IN_THEATRE', 'RECOVERY', 'COMPLETED', 'CANCELLED']),
  reason: text(255).optional(),
  report: text(20_000).optional(),
  version,
});
export type SurgeryStep = z.infer<typeof SurgeryStep>;
