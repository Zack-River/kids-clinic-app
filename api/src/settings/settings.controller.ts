import { Controller, Get, Patch } from '@nestjs/common';
import { AnyStaff, Can, Public, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Input } from '../common/input.js';
import { type ClinicSettings, SettingsService, SettingsUpdate } from './settings.service.js';

@Section('Clinic')
@Controller('clinic')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public('Name, address and phone of the clinic')
  @Get()
  about() {
    return this.settings.about();
  }

  @AnyStaff('All clinic settings')
  @Get('settings')
  read() {
    return this.settings.read();
  }

  @Can('settings.manage', 'Changes the clinic settings')
  @Patch('settings')
  save(@Input(SettingsUpdate) input: Partial<ClinicSettings>, @Me() me: StaffActor) {
    return this.settings.save(me, input);
  }
}
