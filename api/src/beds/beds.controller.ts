import { Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { CacheService } from '../database/cache.service.js';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { WardService } from '../ward/ward.service.js';
import {
  AdmissionFilter,
  AdmissionInput,
  AdmissionUpdate,
  AdmitInput,
  BedChoice,
  BedPlan,
  BedStateInput,
  CancelAdmission,
  Discharge,
  DoseInput,
  MapFilter,
  NoteText,
  OrderInput,
  RisksFilter,
  SignsInput,
  StopOrder,
  WardFilter,
} from './beds.schemas.js';
import { BedsService } from './beds.service.js';

@Section('Beds')
@Controller()
export class BedsController {
  constructor(
    private readonly beds: BedsService,
    private readonly ward: WardService,
    private readonly cache: CacheService,
  ) {}

  @Can('bed.read', 'Every ward, room and bed, with who lies there and who comes next')
  @Get('beds')
  map(@Filters(MapFilter) filter: MapFilter) {
    return this.cache.keep('map', filter, () => this.beds.map(filter));
  }

  @Can('admit', 'The best bed for everyone who waits, chosen together')
  @Get('beds/suggestions')
  suggest() {
    return this.beds.suggest();
  }

  @Can('admit', 'Keeps the chosen beds, all or none')
  @Post('beds/plan')
  @HttpCode(204)
  reserveAll(@Input(BedPlan) input: BedPlan, @Me() me: StaffActor) {
    return this.beds.reserveAll(me, input);
  }

  @Can('bed.read', 'Beds that may still carry a disease. Only those who care for patients see which one')
  @Get('beds/risks')
  risks(@Filters(RisksFilter) filter: RisksFilter, @Me() me: StaffActor) {
    return this.beds.risks(me, filter);
  }

  @Can('bed.read', 'How full each ward will be in the next two weeks')
  @Get('beds/outlook')
  outlook() {
    return this.cache.keep('outlook', null, () => this.beds.outlook());
  }

  @Can('admit', 'Marks a bed as ready, in cleaning, under repair, broken or removed')
  @Put('beds/:id/state')
  @HttpCode(204)
  setState(@Id() id: number, @Input(BedStateInput) input: BedStateInput, @Me() me: StaffActor) {
    return this.beds.setState(me, id, input);
  }

  @Can('bed.read', 'Stays: waiting, in bed, or over')
  @Get('admissions')
  list(@Filters(AdmissionFilter) filter: AdmissionFilter) {
    return this.beds.list(filter);
  }

  @Can('admit', 'Asks for a bed')
  @Post('admissions')
  create(@Input(AdmissionInput) input: AdmissionInput, @Me() me: StaffActor) {
    return this.beds.create(me, input);
  }

  @Can('bed.read', 'One stay. The medical part is only for those who care for the patient')
  @Get('admissions/:id')
  one(@Id() id: number, @Me() me: StaffActor) {
    return this.ward.one(me, id);
  }

  @Can('admit', 'Changes the doctor, the priority or the expected end')
  @Patch('admissions/:id')
  @HttpCode(204)
  update(@Id() id: number, @Input(AdmissionUpdate) input: AdmissionUpdate, @Me() me: StaffActor) {
    return this.beds.update(me, id, input);
  }

  @Can('admit', 'Keeps a bed for a patient who will come')
  @Post('admissions/:id/reserve')
  @HttpCode(204)
  reserve(@Id() id: number, @Input(BedChoice) input: BedChoice, @Me() me: StaffActor) {
    return this.beds.reserve(me, id, input);
  }

  @Can('admit', 'The patient is here and goes to bed')
  @Post('admissions/:id/admit')
  @HttpCode(204)
  admit(@Id() id: number, @Input(AdmitInput) input: AdmitInput, @Me() me: StaffActor) {
    return this.beds.admit(me, id, input);
  }

  @Can('admit', 'The free beds that suit a patient now, those of their own ward first')
  @Get('admissions/:id/beds')
  choices(@Id() id: number) {
    return this.beds.choices(id);
  }

  @Can('admit', 'Moves a patient to another bed')
  @Post('admissions/:id/move')
  @HttpCode(204)
  move(@Id() id: number, @Input(BedChoice) input: BedChoice, @Me() me: StaffActor) {
    return this.beds.move(me, id, input);
  }

  @Can('discharge', 'Ends a stay, with a summary')
  @Post('admissions/:id/discharge')
  @HttpCode(204)
  discharge(@Id() id: number, @Input(Discharge) input: Discharge, @Me() me: StaffActor) {
    return this.beds.discharge(me, id, input);
  }

  @Can('admit', 'Cancels a stay that has not begun')
  @Post('admissions/:id/cancel')
  @HttpCode(204)
  cancel(@Id() id: number, @Input(CancelAdmission) input: CancelAdmission, @Me() me: StaffActor) {
    return this.beds.cancel(me, id, input);
  }

  @Can('ward', 'Who gets worse, whose signs are late, and which doses are due')
  @Get('ward/work')
  work(@Filters(WardFilter) { departmentId }: WardFilter) {
    return this.ward.work(departmentId);
  }

  @Can('ward', 'Beds whose patient is at risk, or has late signs or a late medicine')
  @Get('ward/alerts')
  alerts(@Filters(MapFilter) filter: MapFilter) {
    return this.cache.keep('alerts', filter, () => this.ward.alerts(filter));
  }

  @Can('ward', 'Writes down the vital signs and answers with the early-warning score')
  @Post('admissions/:id/signs')
  addSigns(@Id() id: number, @Input(SignsInput) input: SignsInput, @Me() me: StaffActor) {
    return this.ward.addSigns(me, id, input);
  }

  @Can('ward', 'Adds a note that can never be changed')
  @Post('admissions/:id/notes')
  addNote(@Id() id: number, @Input(NoteText) input: NoteText, @Me() me: StaffActor) {
    return this.ward.addNote(me, id, input);
  }

  @Can('medical', 'Orders a medicine on the ward, after the allergy and dose check')
  @Post('admissions/:id/medicines')
  order(@Id() id: number, @Input(OrderInput) input: OrderInput, @Me() me: StaffActor) {
    return this.ward.order(me, id, input);
  }

  @Can('medical', 'Stops a medicine')
  @Post('ward-medicines/:id/stop')
  @HttpCode(204)
  stop(@Id() id: number, @Input(StopOrder) input: StopOrder, @Me() me: StaffActor) {
    return this.ward.stop(me, id, input);
  }

  @Can('ward', 'Records a dose as given, refused or held')
  @Post('ward-medicines/:id/doses')
  give(@Id() id: number, @Input(DoseInput) input: DoseInput, @Me() me: StaffActor) {
    return this.ward.give(me, id, input);
  }
}
