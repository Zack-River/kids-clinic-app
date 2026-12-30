import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CacheService } from '../database/cache.service.js';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { CaseInput, WithdrawCase } from './disease.schemas.js';
import { DiseaseService } from './disease.service.js';

@Section('Beds')
@Controller()
export class DiseaseController {
  constructor(
    private readonly diseases: DiseaseService,
    private readonly cache: CacheService,
  ) {}

  @Can('ward', 'Everyone who lay in a bed, with the major diseases found then, and what was done to the bed')
  @Get('beds/:id/history')
  history(@Id() id: number) {
    return this.diseases.history(id);
  }

  @Can('ward', 'Major diseases of the last half year, and rooms with more of them than chance explains')
  @Get('ward/diseases')
  overview() {
    return this.cache.keep('diseases', null, () => this.diseases.overview());
  }

  @Can('ward', 'Who shared a room with this patient, or lay in the bed next')
  @Get('disease-cases/:id')
  exposed(@Id() id: number) {
    return this.diseases.exposed(id);
  }

  @Can('medical', 'Records a major disease during a stay')
  @Post('admissions/:id/diseases')
  add(@Id() id: number, @Input(CaseInput) input: CaseInput, @Me() me: StaffActor) {
    return this.diseases.add(me, id, input);
  }

  @Can('medical', 'Takes back a disease that was recorded by mistake. It stays in the log')
  @Post('disease-cases/:id/withdraw')
  @HttpCode(204)
  withdraw(@Id() id: number, @Input(WithdrawCase) input: WithdrawCase, @Me() me: StaffActor) {
    return this.diseases.withdraw(me, id, input);
  }
}
