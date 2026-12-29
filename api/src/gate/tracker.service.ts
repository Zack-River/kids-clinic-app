import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { localDay } from '../common/clock.js';
import { notFound } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { DayService } from '../day/day.service.js';

const minute = 60_000;
/** A family may leave when the call is at least this far away, and must be back this long before it. */
const away = { least: 40 * minute, back: 15 * minute };

/** A private page for each visit. Its link is signed, so nobody finds another family by counting. */
@Injectable()
export class TrackerService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly days: DayService,
  ) {}

  async ticket(visitId: number) {
    const key = `${visitId}.${this.sign(visitId)}`;
    const link = `${this.config.publicUrl}/turn/${key}`;
    return { key, link, picture: await QRCode.toDataURL(link, { margin: 1 }), ...(await this.read(key)) };
  }

  /** The link works on the day of the visit only. */
  async read(key: string) {
    const [, id, mark] = /^(\d{1,10})\.([\w-]{22})$/.exec(key) ?? [];
    if (!id || !timingSafeEqual(Buffer.from(mark), Buffer.from(this.sign(Number(id))))) throw notFound();
    const today = new Date(localDay(new Date(), this.config.timezone));
    const visit = await this.database.visit.findFirst({
      where: { id: Number(id), queueDate: today },
      select: {
        id: true,
        doctorId: true,
        queueNumber: true,
        status: true,
        doctor: { select: { name: true, title: true } },
      },
    });
    if (!visit) throw notFound();

    const isWaiting = visit.status === 'CHECKED_IN';
    const [before, doctors] = await Promise.all([
      isWaiting
        ? this.database.visit.count({
            where: {
              queueDate: today,
              queueNumber: { lt: visit.queueNumber! },
              doctorId: visit.doctorId,
              status: 'CHECKED_IN',
            },
          })
        : 0,
      isWaiting ? this.days.today() : [],
    ]);
    const turn = doctors.flatMap(({ people }) => people).find(({ visitId }) => visitId === visit.id)?.turn ?? null;
    const isFar = turn !== null && turn.from.getTime() - Date.now() >= away.least;
    return {
      number: visit.queueNumber!,
      doctor: [visit.doctor.title, visit.doctor.name].filter(Boolean).join(' '),
      status: visit.status,
      before,
      turn,
      /** Until then the family may wait somewhere else. */
      backBy: isFar ? new Date(turn.from.getTime() - away.back) : null,
    };
  }

  private sign = (visitId: number): string =>
    createHmac('sha256', this.config.key).update(`turn:${visitId}`).digest('base64url').slice(0, 22);
}
