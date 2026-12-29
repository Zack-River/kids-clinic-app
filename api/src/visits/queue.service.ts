import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import QRCode from 'qrcode';
import { debounceTime, from, interval, map, merge, type Observable, share, startWith, Subject, switchMap } from 'rxjs';
import { localDay } from '../common/clock.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import { DayService } from '../day/day.service.js';

const channel = 'queue-changed';

/** The waiting-room screen: numbers and doctors, never a patient's name. */
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly changes = new Subject<void>();
  private listener?: Redis;
  /** One read serves every open screen. Turns move with the clock, so a quiet minute counts as a change. */
  private readonly boards = merge(this.changes.pipe(debounceTime(50)), interval(60_000)).pipe(
    switchMap(() => from(this.board())),
    share(),
  );

  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly days: DayService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.listener = this.redis.duplicate();
    this.listener.on('error', (error) => new Logger('Queue').error(error.message));
    this.listener.on('message', () => {
      this.days.changed();
      this.changes.next();
    });
    await this.listener.subscribe(channel);
  }

  onModuleDestroy(): void {
    this.changes.complete();
    this.listener?.disconnect();
  }

  /** Through Redis, so every copy of the server hears it. A lost message only delays a screen. */
  changed(): void {
    this.days.changed();
    this.redis.publish(channel, '1').catch(() => undefined);
  }

  async board() {
    const day = localDay(new Date(), this.config.timezone);
    const [visits, turns] = await Promise.all([
      this.database.visit.findMany({
        where: { queueDate: new Date(day), status: { in: ['CHECKED_IN', 'WITH_DOCTOR'] } },
        select: {
          id: true,
          queueNumber: true,
          status: true,
          departmentId: true,
          doctor: { select: { name: true, title: true } },
        },
        orderBy: { queueNumber: 'asc' },
      }),
      this.turns(),
    ]);
    const row = ({ queueNumber, departmentId, doctor }: (typeof visits)[number]) => ({
      number: queueNumber,
      departmentId,
      doctor: [doctor.title, doctor.name].filter(Boolean).join(' '),
    });
    return {
      day,
      now: visits.filter(({ status }) => status === 'WITH_DOCTOR').map(row),
      waiting: visits
        .filter(({ status }) => status === 'CHECKED_IN')
        .map((visit) => ({ ...row(visit), turn: turns.get(visit.id) ?? null })),
    };
  }

  /** The board is worth more than the prediction, so it also works without one. */
  private async turns() {
    try {
      const doctors = await this.days.today();
      return new Map(doctors.flatMap(({ people }) => people.map(({ visitId, turn }) => [visitId, turn] as const)));
    } catch (error) {
      new Logger('Queue').error((error as Error).message);
      return new Map<number, null>();
    }
  }

  /** For the screen on the wall: a family scans it and plays on their own phone. */
  async invite() {
    const link = `${this.config.publicUrl}/play`;
    return { link, picture: await QRCode.toDataURL(link, { margin: 1 }) };
  }

  /** The board now, each time it changes, and a sign of life that keeps the line open. */
  live(): Observable<{ type?: string; data: object }> {
    const boards = this.boards.pipe(
      startWith(null),
      switchMap((board) => (board ? [board] : from(this.board()))),
    );
    return merge(
      boards.pipe(map((data) => ({ data }))),
      interval(25_000).pipe(map(() => ({ type: 'ping', data: {} }))),
    );
  }
}
