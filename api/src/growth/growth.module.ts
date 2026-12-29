import { Controller, Get, Module } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Id } from '../common/input.js';
import { GrowthService } from './growth.service.js';

@Section('Growth')
@Controller()
export class GrowthController {
  constructor(private readonly growth: GrowthService) {}

  @Can('measure', "A patient's growth beside the reference curves")
  @Get('patients/:id/growth')
  ofPatient(@Id() id: number) {
    return this.growth.ofPatient(id);
  }
}

@Module({ controllers: [GrowthController], providers: [GrowthService], exports: [GrowthService] })
export class GrowthModule {}
