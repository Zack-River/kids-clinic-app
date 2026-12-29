import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { AnyStaff, Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { StaffInput, StaffUpdate } from './staff.schemas.js';
import { StaffService } from './staff.service.js';

@Section('Staff')
@Controller('staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Can('staff.manage', 'Lists the staff')
  @Get()
  list() {
    return this.staff.list();
  }

  @AnyStaff('Lists the doctors by name')
  @Get('doctors')
  doctors() {
    return this.staff.doctors();
  }

  @AnyStaff('Lists everyone who works here by name, to choose a surgery team')
  @Get('names')
  names() {
    return this.staff.names();
  }

  @Can('staff.manage', 'Adds a staff member and gives a first password')
  @Post()
  create(@Input(StaffInput) input: StaffInput, @Me() me: StaffActor) {
    return this.staff.create(me, input);
  }

  @Can('staff.manage', 'Changes a staff member, or closes the account')
  @Patch(':id')
  update(@Id() id: number, @Input(StaffUpdate) input: StaffUpdate, @Me() me: StaffActor) {
    return this.staff.update(me, id, input);
  }

  @Can('staff.manage', 'Gives a new first password')
  @Post(':id/reset')
  @HttpCode(200)
  reset(@Id() id: number, @Me() me: StaffActor) {
    return this.staff.resetSignIn(me, id);
  }

  @Can('staff.manage', 'Signs a staff member out on every device')
  @Post(':id/sign-out')
  @HttpCode(204)
  signOut(@Id() id: number, @Me() me: StaffActor) {
    return this.staff.signOut(me, id);
  }
}
