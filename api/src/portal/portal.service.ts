import { Injectable } from '@nestjs/common';
import type { GuardianActor } from '../auth/actor.js';
import { addDays, localDay } from '../common/clock.js';
import { notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { DayService } from '../day/day.service.js';
import { wordingFor } from '../families/consent-wording.js';
import { ConsentsService } from '../families/consents.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { VaccinationsService } from '../vaccines/vaccinations.service.js';
import { ScheduleService } from '../visits/schedule.service.js';
import { VisitsService } from '../visits/visits.service.js';
import type { VisitRequest } from './portal.controller.js';

const openRequests = 3;

/** What a parent sees and does. Every method starts from the patients linked to that parent. */
@Injectable()
export class PortalService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly settings: SettingsService,
    private readonly visits: VisitsService,
    private readonly schedule: ScheduleService,
    private readonly vaccinations: VaccinationsService,
    private readonly consents: ConsentsService,
    private readonly days: DayService,
  ) {}

  async me(me: GuardianActor) {
    const patients = await this.database.patient.findMany({
      where: { archivedAt: null, guardians: { some: { guardianId: me.id } } },
      select: { id: true, fullName: true, birthDate: true, sex: true },
      orderBy: { birthDate: 'desc' },
    });
    return { name: me.name, patients };
  }

  /** Their own patients only, and nothing about anyone else in the queue. */
  async today(me: GuardianActor) {
    const [links, doctors] = await Promise.all([
      this.database.patientGuardian.findMany({
        where: { guardianId: me.id, patient: { archivedAt: null } },
        select: { patientId: true },
      }),
      this.days.today(),
    ]);
    const own = new Set(links.map(({ patientId }) => patientId));
    return doctors.flatMap(({ doctor, people }) =>
      people
        .filter(({ patient }) => own.has(patient.id))
        .map(({ visitId, patient, queueNumber, status, startsAt, turn }) => ({
          visitId,
          patient: patient.fullName,
          doctor: [doctor.title, doctor.name].filter(Boolean).join(' '),
          queueNumber,
          status,
          startsAt,
          turn,
        })),
    );
  }

  /** Dates only. What was said in the visit stays with the doctor. */
  async patient(me: GuardianActor, patientId: number) {
    const link = await this.link(me, patientId);
    const { modules, patients } = await this.settings.read();
    const [patient, visits, vaccines, consent] = await Promise.all([
      this.database.patient.findUniqueOrThrow({
        where: { id: patientId },
        select: { id: true, fullName: true, birthDate: true, sex: true },
      }),
      this.database.visit.findMany({
        where: { patientId },
        select: { id: true, startsAt: true, type: true, status: true, doctor: { select: { name: true, title: true } } },
        orderBy: { startsAt: 'desc' },
        take: 30,
      }),
      modules.includes('vaccines') ? this.vaccinations.card(patientId) : null,
      this.database.consent.findFirst({
        where: { patientId, guardianId: me.id, purpose: 'REMINDERS', withdrawnAt: null },
        select: { id: true, givenAt: true },
      }),
    ]);
    return {
      ...patient,
      visits,
      vaccines: vaccines && {
        given: vaccines.given
          .filter(({ voidedAt }) => !voidedAt)
          .map(({ id, vaccine, doseNumber, givenOn, givenElsewhere }) => ({
            id,
            vaccine: vaccine.name,
            doseNumber,
            givenOn,
            givenElsewhere,
          })),
        due: vaccines.due,
      },
      reminders: { consent, canConsent: link.canConsent, wording: wordingFor(patients).REMINDERS },
    };
  }

  doctors() {
    return this.database.user.findMany({
      where: { isPractitioner: true, isActive: true },
      select: {
        id: true,
        name: true,
        title: true,
        department: { select: { id: true, nameAr: true, nameEn: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async freeTimes(doctorId: number, day: string): Promise<Date[]> {
    if (!(await this.settings.read()).online_booking) return [];
    return day > (await this.lastDay()) ? [] : this.schedule.freeTimes(doctorId, day);
  }

  /** Holds the time until reception answers. */
  async request(me: GuardianActor, input: VisitRequest) {
    await this.link(me, input.patientId);
    if (!(await this.settings.read()).online_booking) throw new Problem('booking_closed', 409);
    if (localDay(input.startsAt, this.config.timezone) > (await this.lastDay())) {
      throw new Problem('check_fields', 422, { startsAt: 'too_far' });
    }
    const waiting = await this.database.visit.count({
      where: { requestedById: me.id, status: 'REQUESTED', startsAt: { gt: new Date() } },
    });
    if (waiting >= openRequests) throw new Problem('too_many_open', 409);
    return this.visits.book(me, { ...input, type: 'ROUTINE' });
  }

  async cancel(me: GuardianActor, visitId: number): Promise<void> {
    const visit = await this.database.visit.findUnique({ where: { id: visitId }, select: { patientId: true } });
    if (!visit) throw notFound();
    await this.link(me, visit.patientId);
    await this.visits.cancelByParent(me, visitId);
  }

  async allowReminders(me: GuardianActor, patientId: number) {
    await this.link(me, patientId);
    return this.consents.give(me, patientId, { guardianId: me.id, purpose: 'REMINDERS' });
  }

  async stopReminders(me: GuardianActor, patientId: number): Promise<void> {
    await this.link(me, patientId);
    const consent = await this.database.consent.findFirst({
      where: { patientId, guardianId: me.id, purpose: 'REMINDERS', withdrawnAt: null },
    });
    if (consent) await this.consents.withdraw(me, consent.id);
  }

  /** Another family's patient looks the same as no patient. */
  private async link(me: GuardianActor, patientId: number) {
    const link = await this.database.patientGuardian.findFirst({
      where: { patientId, guardianId: me.id, patient: { archivedAt: null } },
    });
    if (!link) throw notFound();
    return link;
  }

  private async lastDay(): Promise<string> {
    return addDays(localDay(new Date(), this.config.timezone), (await this.settings.read()).booking_days);
  }
}
