import { z } from 'zod';
import { day, id, optionalText, queryId, text, version } from '../common/input.js';

const count = z.number().int().min(1).max(10_000);
const age = z.number().int().min(0).max(6575);

export const VaccineInput = z.object({
  name: text(100),
  category: optionalText(100),
  manufacturer: optionalText(100),
  isLive: z.boolean().default(false),
});
export type VaccineInput = z.infer<typeof VaccineInput>;

export const ScheduleInput = z.object({
  validFrom: day,
  source: text(255),
  doses: z
    .array(
      z
        .object({
          dueAgeDays: age,
          minAgeDays: age,
          minGapDays: z.number().int().min(1).max(3650).nullish(),
          isCompulsory: z.boolean().default(true),
        })
        .refine((dose) => dose.minAgeDays <= dose.dueAgeDays, { message: 'wrong_order', path: ['minAgeDays'] }),
    )
    .min(1)
    .max(20)
    .refine(
      (doses) => doses.every((dose, index) => !index || doses[index - 1].dueAgeDays < dose.dueAgeDays),
      'wrong_order',
    ),
});
export type ScheduleInput = z.infer<typeof ScheduleInput>;
export const Approval = z.object({ validFrom: day });
export type Approval = z.infer<typeof Approval>;

export const Give = z.object({
  batchId: id,
  doseNumber: z.number().int().min(1).max(20),
  visitId: id.optional(),
  note: optionalText(500),
});
export type Give = z.infer<typeof Give>;
export const Elsewhere = z.object({
  vaccineId: id,
  doseNumber: z.number().int().min(1).max(20),
  givenOn: z.iso.date(),
  note: optionalText(500),
});
export type Elsewhere = z.infer<typeof Elsewhere>;
export const Void = z.object({ reason: text(255), version });
export type Void = z.infer<typeof Void>;

export const LateFilter = z.object({
  /** Older patients are left out unless asked for. */
  underYears: z.coerce.number().int().min(1).max(18).default(6),
  vaccineId: queryId.optional(),
  page: z.coerce.number().int().min(0).max(1000).default(0),
});
export type LateFilter = z.infer<typeof LateFilter>;

export const Receive = z.object({
  vaccineId: id,
  batchNumber: text(50),
  expiresOn: z.iso.date(),
  count,
  note: optionalText(255),
});
export type Receive = z.infer<typeof Receive>;
export const StockChange = z.discriminatedUnion('reason', [
  z.object({ reason: z.enum(['WASTED', 'EXPIRED']), count, note: text(255) }),
  z.object({ reason: z.literal('COUNTED'), count: z.number().int().min(0).max(10_000), note: text(255) }),
]);
export type StockChange = z.infer<typeof StockChange>;
