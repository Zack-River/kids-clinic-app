import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { id, text } from '../common/input.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import { pairKey } from '../prescriptions/pair-check.js';

const route = z.enum(['ORAL', 'RECTAL', 'INJECTION', 'INHALED', 'TOPICAL']);

export const IngredientInput = z.object({
  name: text(150).toLowerCase(),
  family: text(60).toLowerCase().nullish(),
  isAntibiotic: z.boolean().default(false),
});
export type IngredientInput = z.infer<typeof IngredientInput>;

export const MedicineInput = z.object({
  name: text(150),
  form: z.enum(['SYRUP', 'DROPS', 'TABLET', 'SUPPOSITORY', 'INJECTION', 'INHALER', 'CREAM', 'OTHER']),
  route,
  strengthLabel: text(60),
  perAmount: z.number().positive().max(1000),
  ingredients: z
    .array(z.object({ ingredientId: id, strengthMg: z.number().positive().max(100_000) }))
    .min(1)
    .max(10),
});
export type MedicineInput = z.infer<typeof MedicineInput>;
export const MedicineState = z.object({ isActive: z.boolean() });
export type MedicineState = z.infer<typeof MedicineState>;
export const MedicineSearch = z.object({ q: z.string().trim().max(100).default('') });
export type MedicineSearch = z.infer<typeof MedicineSearch>;

const milligrams = z.number().positive().max(100_000);
export const RuleInput = z
  .object({
    ingredientId: id,
    route,
    minAgeDays: z.number().int().min(0).max(8000),
    maxAgeDays: z.number().int().min(1).max(8000),
    minMgKgDay: milligrams,
    maxMgKgDay: milligrams,
    maxMgDay: milligrams,
    source: text(255),
  })
  .refine((rule) => rule.minAgeDays < rule.maxAgeDays, { message: 'wrong_order', path: ['maxAgeDays'] })
  .refine((rule) => rule.minMgKgDay <= rule.maxMgKgDay, { message: 'wrong_order', path: ['maxMgKgDay'] });
export type RuleInput = z.infer<typeof RuleInput>;

const Side = z
  .object({ ingredientId: id.optional(), familyId: id.optional() })
  .refine((side) => Boolean(side.ingredientId) !== Boolean(side.familyId), { message: 'choose_one' });
export const PairInput = z.object({
  one: Side,
  two: Side,
  isForbidden: z.boolean().default(false),
  daysAfter: z.number().int().min(0).max(90).default(0),
  riskAr: text(150),
  riskEn: text(150),
  source: text(255),
});
export type PairInput = z.infer<typeof PairInput>;
const named = { select: { name: true } } as const;

/** Medicines, what is in them, and the limits and pairs doctors have approved. */
@Injectable()
export class CatalogueService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  medicines(q: string) {
    return this.database.medicine.findMany({
      where: q
        ? { OR: [{ name: { contains: q } }, { ingredients: { some: { ingredient: { name: { startsWith: q } } } } }] }
        : {},
      include: { ingredients: { include: { ingredient: true } } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      take: 50,
    });
  }

  ingredients() {
    return this.database.ingredient.findMany({ include: { family: true }, orderBy: { name: 'asc' } });
  }

  addIngredient(actor: StaffActor, { family, ...input }: IngredientInput) {
    return this.database.write(async (tx) => {
      const familyId = family
        ? (await tx.drugFamily.upsert({ where: { name: family }, create: { name: family }, update: {} })).id
        : null;
      const ingredient = await tx.ingredient.create({ data: { ...input, familyId } });
      await this.audit.record(tx, actor, {
        action: 'created',
        type: 'Ingredient',
        id: ingredient.id,
        after: { ...input, family },
      });
      return { id: ingredient.id };
    });
  }

  addMedicine(actor: StaffActor, { ingredients, ...input }: MedicineInput) {
    return this.database.write(async (tx) => {
      const medicine = await tx.medicine.create({ data: { ...input, ingredients: { create: ingredients } } });
      await this.audit.record(tx, actor, {
        action: 'created',
        type: 'Medicine',
        id: medicine.id,
        after: { ...input, ingredients },
      });
      return { id: medicine.id };
    });
  }

  setMedicine(actor: StaffActor, medicineId: number, input: MedicineState) {
    return this.database.write(async (tx) => {
      const before = await tx.medicine.findUnique({ where: { id: medicineId } });
      if (!before) throw notFound();
      await tx.medicine.update({ where: { id: medicineId }, data: input });
      await this.audit.record(tx, actor, { action: 'changed', type: 'Medicine', id: medicineId, before, after: input });
    });
  }

  rules() {
    return this.database.doseRule.findMany({
      include: { ingredient: { select: { name: true } }, approvedBy: { select: { name: true } } },
      orderBy: [{ ingredientId: 'asc' }, { route: 'asc' }, { minAgeDays: 'asc' }],
    });
  }

  addRule(actor: StaffActor, input: RuleInput) {
    return this.database.write(async (tx) => {
      await this.refuseOverlap(tx, input);
      const rule = await tx.doseRule.create({ data: input });
      await this.audit.record(tx, actor, { action: 'created', type: 'DoseRule', id: rule.id, after: input });
      return { id: rule.id };
    });
  }

  /** A changed rule must be approved again. */
  changeRule(actor: StaffActor, ruleId: number, input: RuleInput) {
    return this.database.write(async (tx) => {
      const before = await tx.doseRule.findUnique({ where: { id: ruleId } });
      if (!before) throw notFound();
      await this.refuseOverlap(tx, input, ruleId);
      const data = { ...input, approvedAt: null, approvedById: null };
      await tx.doseRule.update({ where: { id: ruleId }, data });
      await this.audit.record(tx, actor, { action: 'changed', type: 'DoseRule', id: ruleId, before, after: data });
    });
  }

  approveRule(actor: StaffActor, ruleId: number) {
    return this.database.write(async (tx) => {
      const saved = await tx.doseRule.updateMany({
        where: { id: ruleId, approvedAt: null },
        data: { approvedAt: new Date(), approvedById: actor.id },
      });
      if (!saved.count) throw notFound();
      await this.audit.record(tx, actor, { action: 'approved', type: 'DoseRule', id: ruleId });
    });
  }

  pairs() {
    return this.database.medicinePair.findMany({
      include: { ingredient: named, family: named, otherIngredient: named, otherFamily: named, approvedBy: named },
      orderBy: [{ isForbidden: 'desc' }, { id: 'asc' }],
    });
  }

  addPair(actor: StaffActor, input: PairInput) {
    return this.database.write(async (tx) => {
      const data = await this.pairOf(tx, input);
      const { id: pairId } = await tx.medicinePair.create({ data });
      await this.audit.record(tx, actor, { action: 'created', type: 'MedicinePair', id: pairId, after: data });
      return { id: pairId };
    });
  }

  /** A changed pair must be approved again. */
  changePair(actor: StaffActor, pairId: number, input: PairInput) {
    return this.database.write(async (tx) => {
      const before = await tx.medicinePair.findUnique({ where: { id: pairId } });
      if (!before) throw notFound();
      const data = { ...(await this.pairOf(tx, input, pairId)), approvedAt: null, approvedById: null };
      await tx.medicinePair.update({ where: { id: pairId }, data });
      await this.audit.record(tx, actor, { action: 'changed', type: 'MedicinePair', id: pairId, before, after: data });
    });
  }

  approvePair(actor: StaffActor, pairId: number) {
    return this.database.write(async (tx) => {
      const saved = await tx.medicinePair.updateMany({
        where: { id: pairId, approvedAt: null },
        data: { approvedAt: new Date(), approvedById: actor.id },
      });
      if (!saved.count) throw notFound();
      await this.audit.record(tx, actor, { action: 'approved', type: 'MedicinePair', id: pairId });
    });
  }

  private async pairOf(tx: Tx, { one, two, ...rest }: PairInput, self?: number) {
    const key = pairKey(one, two);
    const isSame = one.ingredientId !== undefined && one.ingredientId === two.ingredientId;
    if (isSame || (await tx.medicinePair.count({ where: { id: { not: self }, pairKey: key } })))
      throw new Problem('check_fields', 422, { two: 'repeated' });
    return {
      ...rest,
      pairKey: key,
      ingredientId: one.ingredientId ?? null,
      familyId: one.familyId ?? null,
      otherIngredientId: two.ingredientId ?? null,
      otherFamilyId: two.familyId ?? null,
    };
  }

  private async refuseOverlap(tx: Tx, rule: RuleInput, self?: number): Promise<void> {
    const { ingredientId, route, minAgeDays, maxAgeDays } = rule;
    const clash = await tx.doseRule.count({
      where: { id: { not: self }, ingredientId, route, minAgeDays: { lt: maxAgeDays }, maxAgeDays: { gt: minAgeDays } },
    });
    if (clash) throw new Problem('check_fields', 422, { minAgeDays: 'overlaps' });
  }
}
