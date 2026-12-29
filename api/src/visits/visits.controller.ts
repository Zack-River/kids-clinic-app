import { Controller, Delete, Get, HttpCode, type MessageEvent, Post, Put, Sse } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { Can, Public, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { MeasurementsService } from './measurements.service.js';
import { QueueService } from './queue.service.js';
import { ScheduleService } from './schedule.service.js';
import {
  Absence,
  Booking,
  DayFilter,
  FreeFilter,
  Hours,
  MeasurementInput,
  Move,
  MoveAll,
  Step,
  WalkIn,
} from './visits.schemas.js';
import { VisitsService } from './visits.service.js';

@Section('Visits')
@Controller()
export class VisitsController {
  constructor(
    private readonly visits: VisitsService,
    private readonly schedule: ScheduleService,
    private readonly measurements: MeasurementsService,
    private readonly queue: QueueService,
  ) {}

  @Can('visit.read', 'The visits of one day, for all doctors or one')
  @Get('visits')
  day(@Filters(DayFilter) filter: DayFilter) {
    return this.visits.day(filter);
  }

  @Can('visit.write', 'Requests from parents that wait for an answer')
  @Get('visits/requests')
  requests() {
    return this.visits.requests();
  }

  @Can('visit.read', 'One visit')
  @Get('visits/:id')
  one(@Id() id: number) {
    return this.visits.one(id);
  }

  @Can('visit.read', "A patient's visits, newest first")
  @Get('patients/:id/visits')
  ofPatient(@Id() id: number) {
    return this.visits.ofPatient(id);
  }

  @Can('visit.write', 'Books a free time')
  @Post('visits')
  book(@Input(Booking) input: Booking, @Me() me: StaffActor) {
    return this.visits.book(me, input);
  }

  @Can('visit.write', 'Takes a patient who came without a booking')
  @Post('visits/walk-in')
  walkIn(@Input(WalkIn) input: WalkIn, @Me() me: StaffActor) {
    return this.visits.walkIn(me, input);
  }

  @Can('visit.write', 'Moves a visit to another time or doctor')
  @Post('visits/:id/move')
  @HttpCode(204)
  move(@Id() id: number, @Input(Move) input: Move, @Me() me: StaffActor) {
    return this.visits.move(me, id, input);
  }

  @Can('visit.write', 'Gives several families a new time on the same day, all or none')
  @Post('visits/move-all')
  @HttpCode(204)
  moveAll(@Input(MoveAll) input: MoveAll, @Me() me: StaffActor) {
    return this.visits.moveAll(me, input);
  }

  @Can('visit.read', 'Moves a visit to its next step: arrived, with the doctor, finished, cancelled or missed')
  @Post('visits/:id/step')
  @HttpCode(204)
  step(@Id() id: number, @Input(Step) input: Step, @Me() me: StaffActor) {
    return this.visits.step(me, id, input);
  }

  @Can('measure', "Records or corrects a visit's measurements")
  @Put('visits/:id/measurement')
  measure(@Id() id: number, @Input(MeasurementInput) input: MeasurementInput, @Me() me: StaffActor) {
    return this.measurements.save(me, id, input);
  }

  @Can('measure', "A visit's measurements")
  @Get('visits/:id/measurement')
  measurement(@Id() id: number) {
    return this.measurements.ofVisit(id).then((found) => found ?? {});
  }

  @Can('measure', "A patient's measurements over time")
  @Get('patients/:id/measurements')
  measurementsOf(@Id() id: number) {
    return this.measurements.ofPatient(id);
  }

  @Can('visit.read', "A doctor's working hours and time off")
  @Get('doctors/:id/hours')
  hours(@Id() id: number) {
    return this.schedule.read(id);
  }

  @Can('settings.manage', "Replaces a doctor's working hours")
  @Put('doctors/:id/hours')
  @HttpCode(204)
  setHours(@Id() id: number, @Input(Hours) input: Hours, @Me() me: StaffActor) {
    return this.schedule.setHours(me, id, input);
  }

  @Can('settings.manage', 'Adds time off')
  @Post('doctors/:id/absences')
  addAbsence(@Id() id: number, @Input(Absence) input: Absence, @Me() me: StaffActor) {
    return this.schedule.addAbsence(me, id, input);
  }

  @Can('settings.manage', 'Closes the clinic: the same days off for every doctor')
  @Post('absences')
  closeClinic(@Input(Absence) input: Absence, @Me() me: StaffActor) {
    return this.schedule.closeClinic(me, input);
  }

  @Can('settings.manage', 'Removes time off')
  @Delete('absences/:id')
  @HttpCode(204)
  removeAbsence(@Id() id: number, @Me() me: StaffActor) {
    return this.schedule.removeAbsence(me, id);
  }

  @Can('visit.read', "A doctor's free times on a day")
  @Get('doctors/:id/free-times')
  freeTimes(@Id() id: number, @Filters(FreeFilter) { day, serviceId }: FreeFilter) {
    return this.schedule.freeTimes(id, day, serviceId);
  }

  @Public('The waiting-room board: numbers and doctors only')
  @Get('queue')
  board() {
    return this.queue.board();
  }

  @Public('The address of the waiting game, as a code to scan')
  @Get('queue/invite')
  invite() {
    return this.queue.invite();
  }

  @Public('The same board, sent again each time it changes')
  @Sse('queue/live')
  live(): Observable<MessageEvent> {
    return this.queue.live();
  }
}
