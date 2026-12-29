import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { momentAt } from '../common/clock.js';
import { paging } from '../common/input.js';
import { notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SettingsService } from '../settings/settings.service.js';
import { VaccinationsService } from '../vaccines/vaccinations.service.js';
import { Sender } from './sender.js';
import { wording } from './wording.js';

export const MessageFilter = z.object({
  status: z.enum(['WAITING', 'SENT', 'DELIVERED', 'FAILED', 'CANCELLED']).optional(),
  ...paging,
});
export type MessageFilter = z.infer<typeof MessageFilter>;

const details = {
  consent: {
    select: {
      withdrawnAt: true,
      link: {
        select: {
          guardian: { select: { fullName: true, phone: true, archivedAt: true } },
          patient: { select: { fullName: true, archivedAt: true } },
        },
      },
    },
  },
  visit: { select: { status: true, startsAt: true } },
} as const satisfies Prisma.MessageInclude;
type Message = Prisma.MessageGetPayload<{ include: typeof details }>;

@Injectable()
export class MessagesService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly vaccinations: VaccinationsService,
    private readonly sender: Sender,
  ) {}

  async list({ status, before, size }: MessageFilter) {
    const rows = await this.database.message.findMany({
      where: { status, id: { lt: before } },
      include: details,
      orderBy: { id: 'desc' },
      take: size,
    });
    const clinic = await this.settings.read();
    return {
      /** False: nothing goes out by itself, so reception calls or writes. */
      automatic: this.sender.ready,
      messages: rows.map((row) => ({
        id: row.id,
        patientId: row.patientId,
        patient: row.consent.link.patient.fullName,
        guardian: row.consent.link.guardian.fullName,
        phone: row.consent.link.guardian.phone,
        template: row.template,
        status: row.status,
        sendAt: row.sendAt,
        sentAt: row.sentAt,
        error: row.error,
        text: wording(row.template, this.about(row), clinic, this.config.timezone),
      })),
    };
  }

  /** Reception called the family or wrote to them. */
  markDone(actor: StaffActor, id: number): Promise<void> {
    return this.database.write(async (tx) => {
      const saved = await tx.message.updateMany({
        where: { id, status: { in: ['WAITING', 'FAILED'] } },
        data: { status: 'SENT', channel: 'CALL', sentAt: new Date(), error: null },
      });
      if (!saved.count) {
        if (await tx.message.count({ where: { id } })) throw new Problem('already_closed', 409);
        throw notFound();
      }
      await this.audit.record(tx, actor, { action: 'told_by_hand', type: 'Message', id });
    });
  }

  /** Messages whose time has come. */
  async due(): Promise<number[]> {
    if (!this.sender.ready) return [];
    const rows = await this.database.message.findMany({
      where: { status: 'WAITING', sendAt: { lte: new Date() } },
      select: { id: true },
      orderBy: { sendAt: 'asc' },
      take: 500,
    });
    return rows.map(({ id }) => id);
  }

  /** Looks again right before sending, since a family may have changed its mind. Throws to be tried again. */
  async send(id: number, isLastTry: boolean): Promise<void> {
    const message = await this.database.message.findUnique({ where: { id }, include: details });
    if (message?.status !== 'WAITING') return;
    const to = message.consent.link.guardian.phone;
    if (!to || !(await this.isStillWanted(message))) return this.close(id, { status: 'CANCELLED' });

    const text = wording(message.template, this.about(message), await this.settings.read(), this.config.timezone);
    try {
      const providerRef = await this.sender.send({ to, text, key: message.dedupeKey });
      await this.close(id, { status: 'SENT', sentAt: new Date(), providerRef });
    } catch (error) {
      if (!isLastTry) throw error;
      await this.close(id, { status: 'FAILED', error: (error as Error).message.slice(0, 255) });
    }
  }

  private async isStillWanted({ consent, visit, scheduleId, patientId }: Message): Promise<boolean> {
    const { guardian, patient } = consent.link;
    if (consent.withdrawnAt || guardian.archivedAt || patient.archivedAt) return false;
    if (visit) return visit.status === 'SCHEDULED' && visit.startsAt > new Date();
    return (await this.settings.open()).has('vaccines') && this.vaccinations.isMissing(patientId, scheduleId!);
  }

  private async close(id: number, data: Prisma.MessageUpdateManyMutationInput): Promise<void> {
    await this.database.message.updateMany({ where: { id, status: 'WAITING' }, data });
  }

  /** The visit's time, or the day a dose is due, which is the last part of its key. */
  private about({ visit, dedupeKey }: Message): Date {
    return visit?.startsAt ?? momentAt(dedupeKey.split(':').at(-1)!, 720, this.config.timezone);
  }
}
