import { Injectable } from '@nestjs/common';
import { addDays, dayBounds, localDay, momentAt } from '../common/clock.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { VaccinationsService } from '../vaccines/vaccinations.service.js';
import type { Template } from './wording.js';

/** Four in the afternoon, when most families can still answer or call. */
const visitHour = 16 * 60;
const vaccineHour = 11 * 60;
/** Too late to be of use. */
const shortestNotice = 3 * 3_600_000;
export const vaccineNoticeDays = 3;

/** Writes the reminders that are due soon. Running it again adds nothing. */
@Injectable()
export class RemindersService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly vaccinations: VaccinationsService,
  ) {}

  async prepare(): Promise<number> {
    return (await this.forVisits()) + (await this.forVaccines());
  }

  /** For every confirmed visit until the end of tomorrow. */
  private async forVisits(): Promise<number> {
    const zone = this.config.timezone;
    const now = new Date();
    const visits = await this.database.visit.findMany({
      where: {
        status: 'SCHEDULED',
        startsAt: {
          gt: new Date(now.getTime() + shortestNotice),
          lt: dayBounds(addDays(localDay(now, zone), 1), zone).to,
        },
      },
      select: { id: true, childId: true, startsAt: true },
    });
    return this.write(
      'visit_tomorrow',
      visits.map(({ id, childId, startsAt }) => ({
        childId,
        visitId: id,
        sendAt: momentAt(addDays(localDay(startsAt, zone), -1), visitHour, zone),
        // The time is part of the key, so a moved visit gets a new reminder.
        dedupeKey: `visit:${id}:${startsAt.getTime() / 60_000}`,
      })),
    );
  }

  private async forVaccines(): Promise<number> {
    const zone = this.config.timezone;
    const today = localDay(new Date(), zone);
    const doses = await this.vaccinations.waiting({
      from: today,
      to: addDays(today, vaccineNoticeDays),
      underYears: 18,
      limit: 5000,
    });
    return this.write(
      'vaccine_due',
      doses.map(({ childId, scheduleId, dueOn }) => ({
        childId,
        scheduleId,
        sendAt: momentAt(addDays(dueOn, -vaccineNoticeDays), vaccineHour, zone),
        dedupeKey: `vaccine:${childId}:${scheduleId}:${dueOn}`,
      })),
    );
  }

  /** Only for a child with a guardian who agreed and has a phone. The primary guardian comes first. */
  private async write(
    template: Template,
    wanted: { childId: number; visitId?: number; scheduleId?: number; sendAt: Date; dedupeKey: string }[],
  ): Promise<number> {
    if (!wanted.length) return 0;
    const consents = await this.database.consent.findMany({
      where: {
        childId: { in: [...new Set(wanted.map(({ childId }) => childId))] },
        purpose: 'REMINDERS',
        withdrawnAt: null,
        link: { guardian: { phone: { not: null }, archivedAt: null }, child: { archivedAt: null } },
      },
      select: {
        id: true,
        childId: true,
        guardianId: true,
        link: { select: { child: { select: { primaryGuardianId: true } } } },
      },
      orderBy: { id: 'asc' },
    });
    const chosen = new Map<number, (typeof consents)[number]>();
    for (const consent of consents) {
      const isPrimary = consent.link.child.primaryGuardianId === consent.guardianId;
      if (isPrimary || !chosen.has(consent.childId)) chosen.set(consent.childId, consent);
    }

    const now = new Date();
    const data = wanted.flatMap(({ sendAt, ...one }): Prisma.MessageCreateManyInput[] => {
      const consent = chosen.get(one.childId);
      if (!consent) return [];
      const at = sendAt > now ? sendAt : now;
      return [
        { ...one, template, guardianId: consent.guardianId, consentId: consent.id, channel: 'WHATSAPP', sendAt: at },
      ];
    });
    return this.database.write(async (tx) => (await tx.message.createMany({ data, skipDuplicates: true })).count);
  }
}
