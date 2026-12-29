import { z } from 'zod';
import { day, id, optionalText, paging, text, version } from '../common/input.js';

export const relationship = z.enum([
  'MOTHER',
  'FATHER',
  'GRANDPARENT',
  'SPOUSE',
  'SIBLING',
  'SON_OR_DAUGHTER',
  'SELF',
  'OTHER',
]);
const phone = z.string().trim().min(5).max(30);

const patientFields = {
  fullName: text(150),
  birthDate: day,
  sex: z.enum(['MALE', 'FEMALE']),
  bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullish(),
};

const NewGuardian = z.object({
  fullName: text(150),
  phone,
  secondPhone: phone.nullish(),
  address: optionalText(255),
});

/** Either someone already registered, or a new person. */
const guardian = z
  .object({
    guardianId: id.optional(),
    person: NewGuardian.optional(),
    relationship,
    canConsent: z.boolean().default(true),
  })
  .refine((value) => Boolean(value.guardianId) !== Boolean(value.person), { message: 'choose_one', path: ['person'] });

export const PatientInput = z.object({ ...patientFields, guardian, evenIfRegistered: z.boolean().default(false) });
export type PatientInput = z.infer<typeof PatientInput>;

export const PatientUpdate = z.object(patientFields).partial().extend({ version });
export type PatientUpdate = z.infer<typeof PatientUpdate>;

export const HealthUpdate = z.object({
  chronicConditions: optionalText(2000),
  currentMedicines: optionalText(2000),
  version,
});
export type HealthUpdate = z.infer<typeof HealthUpdate>;

export const Archive = z.object({ archived: z.boolean(), version });
export type Archive = z.infer<typeof Archive>;

export const GuardianLink = guardian;
export type GuardianLink = z.infer<typeof GuardianLink>;

export const LinkUpdate = z.object({ relationship, canConsent: z.boolean(), primary: z.literal(true) }).partial();
export type LinkUpdate = z.infer<typeof LinkUpdate>;

export const GuardianUpdate = z
  .object({ fullName: text(150), phone, secondPhone: phone.nullable(), address: z.string().trim().max(255).nullable() })
  .partial()
  .extend({ version });
export type GuardianUpdate = z.infer<typeof GuardianUpdate>;

export const ConsentInput = z.object({
  guardianId: id,
  purpose: z.enum(['CARE_RECORD', 'REMINDERS']),
  attachmentId: id.nullish(),
});
export type ConsentInput = z.infer<typeof ConsentInput>;

export const PatientSearch = z.object({
  q: z.string().trim().max(100).default(''),
  archived: z.enum(['true', 'false']).default('false'),
  ...paging,
});
export type PatientSearch = z.infer<typeof PatientSearch>;

export const GuardianSearch = z.object({ q: z.string().trim().min(2).max(100) });
export type GuardianSearch = z.infer<typeof GuardianSearch>;
