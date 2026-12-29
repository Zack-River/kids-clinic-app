import { Controller, Get, Module } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Id } from '../common/input.js';
import { GrowthService } from './growth.service.js';

@Section('Growth')
@Controller()
export class GrowthController {
  constructor(private readonly growth: GrowthService) {}

  @Can('measure', "A child's growth beside the reference curves")
  @Get('children/:id/growth')
  ofChild(@Id() id: number) {
    return this.growth.ofChild(id);
  }
}

@Module({ controllers: [GrowthController], providers: [GrowthService], exports: [GrowthService] })
export class GrowthModule {}
