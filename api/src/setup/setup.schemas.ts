import { z } from 'zod';
import { id, optionalText, text } from '../common/input.js';

const name = { nameAr: text(80), nameEn: text(80) };
const money = z.number().min(0).max(1_000_000).multipleOf(0.01);
const isActive = z.boolean();
const minute = z.number().int().min(0).max(1440);
const limit = z.number().min(-1_000_000).max(1_000_000).multipleOf(0.001).nullable();

/** The lists that an owner or manager keeps. Each is read and saved in the same way. */
export const lists = {
  departments: z.object({
    ...name,
    kind: z.enum(['CLINIC', 'WARD', 'EMERGENCY', 'THEATRE', 'LAB', 'OFFICE']),
    location: optionalText(100),
    isActive,
  }),
  services: z.object({
    ...name,
    departmentId: id.nullable(),
    price: money,
    minutes: z.number().int().min(5).max(480),
    isActive,
  }),
  rooms: z.object({
    departmentId: id,
    name: text(40),
    kind: z.enum(['WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION']),
    guests: z.enum(['ANY', 'MALE', 'FEMALE']),
    nightPrice: money,
    isActive,
  }),
  theatres: z.object({
    departmentId: id,
    name: text(40),
    openMinute: minute,
    closeMinute: minute,
    turnoverMinutes: z.number().int().min(0).max(240),
    isActive,
  }),
  equipment: z.object({ ...name, count: z.number().int().min(0).max(1000) }),
  procedures: z.object({
    ...name,
    departmentId: id,
    minutes: z.number().int().min(5).max(1440),
    price: money,
    hasSide: z.boolean(),
    isActive,
  }),
  tests: z.object({
    ...name,
    kind: z.enum(['LAB', 'IMAGING']),
    unit: optionalText(20),
    low: limit,
    high: limit,
    criticalLow: limit,
    criticalHigh: limit,
    price: money,
    isActive,
  }),
  diseases: z.object({
    nameAr: text(100),
    nameEn: text(100),
    spread: z.enum(['CONTACT', 'DROPLET', 'AIR']),
    hiddenDays: z.number().int().min(1).max(365),
    watchDays: z.number().int().min(1).max(365),
    surfaceDays: z.number().int().min(0).max(365),
    isActive,
  }),
  insurers: z.object({ name: text(100), phone: optionalText(50), isActive }),
};
export type ListName = keyof typeof lists;
export const listNames = Object.keys(lists) as ListName[];

/** Left out when adding, these start like this. */
export const starts: Partial<Record<ListName, Record<string, unknown>>> = {
  departments: { kind: 'CLINIC', isActive: true },
  services: { departmentId: null, price: 0, minutes: 15, isActive: true },
  rooms: { kind: 'WARD', guests: 'ANY', nightPrice: 0, isActive: true },
  theatres: { openMinute: 480, closeMinute: 960, turnoverMinutes: 20, isActive: true },
  procedures: { price: 0, hasSide: false, isActive: true },
  tests: { kind: 'LAB', low: null, high: null, criticalLow: null, criticalHigh: null, price: 0, isActive: true },
  diseases: { spread: 'CONTACT', hiddenDays: 2, surfaceDays: 0, isActive: true },
  insurers: { isActive: true },
};

export const BedsInput = z.object({ count: z.number().int().min(1).max(60) });
export type BedsInput = z.infer<typeof BedsInput>;
export const NeedsInput = z.object({ equipmentIds: z.array(id).max(20) });
export type NeedsInput = z.infer<typeof NeedsInput>;

const option = z.object({ id: id.optional(), nameAr: text(80), nameEn: text(80) });
const fieldShape = {
  nameAr: text(100),
  nameEn: text(100),
  departmentId: id.nullable(),
  unit: z.string().trim().max(20).nullable(),
  minimum: limit,
  maximum: limit,
  isRequired: z.boolean(),
  isMedical: z.boolean(),
  position: z.number().int().min(0).max(1000),
  isActive: z.boolean(),
  options: z.array(option).max(40),
};
export const FieldInput = z.object({
  place: z.enum(['PATIENT', 'VISIT', 'ADMISSION', 'SURGERY']),
  kind: z.enum(['TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'YES_NO', 'CHOICE', 'CHOICES']),
  ...fieldShape,
  unit: optionalText(20),
  departmentId: fieldShape.departmentId.default(null),
  minimum: limit.default(null),
  maximum: limit.default(null),
  isRequired: z.boolean().default(false),
  isMedical: z.boolean().default(true),
  position: fieldShape.position.default(0),
  isActive: z.boolean().default(true),
  options: fieldShape.options.default([]),
});
export type FieldInput = z.infer<typeof FieldInput>;
export const FieldUpdate = z.object(fieldShape).partial();
export type FieldUpdate = z.infer<typeof FieldUpdate>;

export const Answers = z.object({
  answers: z.record(
    z.string().regex(/^\d{1,9}$/),
    z.union([z.string().max(2000), z.number(), z.boolean(), z.array(id).max(40)]).nullable(),
  ),
});
export type Answers = z.infer<typeof Answers>;

export const PositionInput = z.object({
  nameAr: text(60),
  nameEn: text(60),
  permissions: z.array(z.string().max(30)).min(1).max(60),
  isActive: z.boolean().default(true),
});
export type PositionInput = z.infer<typeof PositionInput>;

export const ProfileChoice = z.object({ profile: z.string().max(20) });
export type ProfileChoice = z.infer<typeof ProfileChoice>;
