import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { forbidden, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import { colours, type Module, modules } from './shape.js';

/** Kept as text in the database. */
const flag = z.union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')]);

const moduleList = z.union([
  z.array(z.enum(modules)),
  z.string().transform((value) => modules.filter((one) => value.split(',').includes(one))),
]);

const fields = {
  /** One clinic, a centre with several, or a hospital. */
  size: z.enum(['CLINIC', 'CENTRE', 'HOSPITAL']),
  /** Whom it serves. It decides the wording, and the oldest age allowed. */
  patients: z.enum(['CHILDREN', 'EVERYONE']),
  modules: moduleList,
  colour: z.enum(colours),
  clinic_name: z.string().trim().min(1).max(100),
  clinic_address: z.string().trim().max(200),
  clinic_phone: z.string().trim().max(50),
  print_footer: z.string().trim().max(200),
  visit_fee: z.coerce.number().min(0).max(100_000).multipleOf(0.01),
  /** How far ahead a parent may ask for a visit. */
  booking_days: z.coerce.number().int().min(1).max(180),
  /** This many usable doses or fewer is called low. */
  low_stock: z.coerce.number().int().min(0).max(1000),
  /** A batch that ends within this many days is shown as expiring. */
  expiry_days: z.coerce.number().int().min(1).max(365),
  /** Parents may ask for a visit from home. */
  online_booking: flag,
  /** A family may take a turn without a booking at the entrance screen. */
  gate_turns: flag,
  /** Reception may give money back. Only an owner decides this. */
  desk_refunds: flag,
  /** A line for families, on their pages and on the waiting-room screen. */
  notice: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .transform((value) => value ?? ''),
};
const defaults = {
  size: 'CLINIC',
  patients: 'CHILDREN',
  modules: 'vaccines,growth,games',
  colour: 'teal',
  clinic_name: 'Kids Clinic',
  clinic_address: '',
  clinic_phone: '',
  print_footer: '',
  visit_fee: 0,
  booking_days: 30,
  low_stock: 5,
  expiry_days: 60,
  online_booking: true,
  gate_turns: true,
  desk_refunds: true,
  notice: '',
};

const ClinicSettings = z.object(fields);
export type ClinicSettings = z.infer<typeof ClinicSettings>;
export const SettingsUpdate = ClinicSettings.partial();

@Injectable()
export class SettingsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async read(): Promise<ClinicSettings> {
    const rows = await this.database.setting.findMany();
    return ClinicSettings.parse({ ...defaults, ...Object.fromEntries(rows.map(({ key, value }) => [key, value])) });
  }

  /** The parts that are on. Read with every request, so it reads one row only. */
  async open(): Promise<Set<Module>> {
    const row = await this.database.setting.findUnique({ where: { key: 'modules' } });
    return new Set(moduleList.parse(row?.value ?? defaults.modules));
  }

  /** What anyone may know before signing in. */
  async about() {
    const { clinic_name, clinic_address, clinic_phone, print_footer, booking_days, online_booking, notice, ...shape } =
      await this.read();
    const { timezone } = this.config;
    return {
      name: clinic_name,
      address: clinic_address,
      phone: clinic_phone,
      printFooter: print_footer,
      bookingDays: booking_days,
      bookingOpen: online_booking,
      notice,
      size: shape.size,
      patients: shape.patients,
      modules: shape.modules,
      colour: shape.colour,
      timezone,
    };
  }

  async save(actor: StaffActor, input: Partial<ClinicSettings>): Promise<ClinicSettings> {
    const before = await this.read();
    if (input.desk_refunds !== undefined && input.desk_refunds !== before.desk_refunds && actor.role !== 'OWNER') {
      throw forbidden('owner_only');
    }
    const changesParts = input.modules && String(input.modules) !== String(before.modules);
    if (changesParts && actor.role !== 'OWNER') throw forbidden('owner_only');
    const sent = Object.entries(input);
    await this.database.write(async (tx) => {
      if (input.modules) await this.refuseIfUsed(tx, new Set(input.modules));
      for (const [key, value] of sent) {
        await tx.setting.upsert({
          where: { key },
          create: { key, value: String(value) },
          update: { value: String(value) },
        });
      }
      await this.audit.record(tx, actor, {
        action: 'changed',
        type: 'Settings',
        before,
        after: Object.fromEntries(sent),
      });
    });
    return this.read();
  }

  /** A part with open work stays on, or a patient in a bed would vanish from every screen. */
  private async refuseIfUsed(tx: Tx, open: Set<Module>): Promise<void> {
    const work: [Module, () => Promise<number>][] = [
      ['beds', () => tx.admission.count({ where: { status: { in: ['WAITING', 'ADMITTED'] } } })],
      [
        'surgery',
        () => tx.surgery.count({ where: { status: { in: ['REQUESTED', 'SCHEDULED', 'IN_THEATRE', 'RECOVERY'] } } }),
      ],
      ['emergency', () => tx.emergencyCase.count({ where: { status: { not: 'CLOSED' } } })],
      ['tests', () => tx.testOrder.count({ where: { status: { in: ['ORDERED', 'TAKEN'] } } })],
      ['bills', () => tx.bill.count({ where: { status: 'OPEN' } })],
    ];
    for (const [module, count] of work) {
      if (!open.has(module) && (await count())) throw new Problem('part_in_use', 409, undefined, { part: module });
    }
  }
}
