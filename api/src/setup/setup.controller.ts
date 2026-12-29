import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBody, ApiParam } from '@nestjs/swagger';
import { AnyStaff, Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { FormPlace } from '../generated/prisma/enums.js';
import { FormsService } from './forms.service.js';
import { ListsService } from './lists.service.js';
import {
  Answers,
  BedsInput,
  FieldInput,
  FieldUpdate,
  listNames,
  NeedsInput,
  PositionInput,
  ProfileChoice,
} from './setup.schemas.js';
import { SetupService } from './setup.service.js';

const Place = () => Param('place', new ParseEnumPipe(FormPlace));

@Section('Setup')
@Controller()
export class SetupController {
  constructor(
    private readonly setup: SetupService,
    private readonly lists: ListsService,
    private readonly forms: FormsService,
  ) {}

  @Can('settings.manage', 'Ready-made starts for each kind of clinic, up to a hospital')
  @Get('setup/profiles')
  profiles() {
    return this.setup.profiles();
  }

  @Can('settings.manage', 'Turns the right parts on and adds missing departments, services and questions')
  @Post('setup/profile')
  @HttpCode(200)
  apply(@Input(ProfileChoice) { profile }: ProfileChoice, @Me() me: StaffActor) {
    return this.setup.apply(me, profile);
  }

  @Can('staff.manage', 'The positions made by the owner, and the permissions they may hold')
  @Get('setup/positions')
  positions() {
    return this.setup.positions();
  }

  @Can('staff.manage', 'Makes a position')
  @Post('setup/positions')
  addPosition(@Input(PositionInput) input: PositionInput, @Me() me: StaffActor) {
    return this.setup.addPosition(me, input);
  }

  @Can('staff.manage', 'Changes a position')
  @Put('setup/positions/:id')
  @HttpCode(204)
  changePosition(@Id() id: number, @Input(PositionInput) input: PositionInput, @Me() me: StaffActor) {
    return this.setup.changePosition(me, id, input);
  }

  @AnyStaff('One list: departments, services, rooms, theatres, equipment, procedures, tests, diseases or insurers')
  @ApiParam({ name: 'list', enum: listNames })
  @Get('lists/:list')
  list(@Param('list') list: string) {
    return this.lists.read(list);
  }

  @Can('settings.manage', 'Adds a line to a list')
  @ApiParam({ name: 'list', enum: listNames })
  @ApiBody({ schema: { type: 'object' } })
  @Post('lists/:list')
  add(@Param('list') list: string, @Body() body: unknown, @Me() me: StaffActor) {
    return this.lists.add(me, list, body);
  }

  @Can('settings.manage', 'Changes a line of a list')
  @ApiParam({ name: 'list', enum: listNames })
  @ApiBody({ schema: { type: 'object' } })
  @Patch('lists/:list/:id')
  @HttpCode(204)
  change(@Param('list') list: string, @Id() id: number, @Body() body: unknown, @Me() me: StaffActor) {
    return this.lists.change(me, list, id, body);
  }

  @Can('settings.manage', 'Adds beds to a room')
  @Post('rooms/:id/beds')
  addBeds(@Id() id: number, @Input(BedsInput) input: BedsInput, @Me() me: StaffActor) {
    return this.lists.addBeds(me, id, input);
  }

  @Can('settings.manage', 'Sets the equipment that a procedure needs')
  @Put('procedures/:id/equipment')
  @HttpCode(204)
  setNeeds(@Id() id: number, @Input(NeedsInput) input: NeedsInput, @Me() me: StaffActor) {
    return this.lists.setNeeds(me, id, input);
  }

  @Can('settings.manage', 'Every question the clinic added to a form')
  @Get('setup/fields')
  fields() {
    return this.forms.fields();
  }

  @Can('settings.manage', 'Adds a question to a form')
  @Post('setup/fields')
  addField(@Input(FieldInput) input: FieldInput, @Me() me: StaffActor) {
    return this.forms.addField(me, input);
  }

  @Can('settings.manage', 'Changes or hides a question')
  @Patch('setup/fields/:id')
  @HttpCode(204)
  changeField(@Id() id: number, @Input(FieldUpdate) input: FieldUpdate, @Me() me: StaffActor) {
    return this.forms.changeField(me, id, input);
  }

  @AnyStaff("The clinic's own questions for one patient, visit, stay or surgery")
  @ApiParam({ name: 'place', enum: FormPlace })
  @Get('forms/:place/:id')
  form(@Place() place: FormPlace, @Id() id: number, @Me() me: StaffActor) {
    return this.forms.read(me, place, id);
  }

  @AnyStaff('Saves the answers. Each form checks its own permission')
  @ApiParam({ name: 'place', enum: FormPlace })
  @Put('forms/:place/:id')
  @HttpCode(204)
  saveForm(@Place() place: FormPlace, @Id() id: number, @Input(Answers) input: Answers, @Me() me: StaffActor) {
    return this.forms.save(me, place, id, input);
  }
}
