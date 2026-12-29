import { z } from 'zod';
import { id, optionalText, text } from '../common/input.js';

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
export const CaseInput = z.object({
  diseaseId: id,
  foundAt: moment.optional(),
  contagiousFrom: moment.optional(),
  note: optionalText(500),
});
export type CaseInput = z.infer<typeof CaseInput>;
export const WithdrawCase = z.object({ reason: text(500) });
export type WithdrawCase = z.infer<typeof WithdrawCase>;
