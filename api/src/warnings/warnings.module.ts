import { Controller, Get, Module } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { VaccinesModule } from '../vaccines/vaccines.module.js';
import { WarningsService } from './warnings.service.js';

@Section('Early warnings')
@Controller('warnings')
export class WarningsController {
  constructor(private readonly warnings: WarningsService) {}

  @Can('measure', 'Patients whose growth leaves their own curve')
  @Get('growth')
  growth() {
    return this.warnings.growth();
  }

  @Can('medical', 'Illnesses seen more often than usual')
  @Get('illness')
  illness() {
    return this.warnings.illness();
  }

  @Can('stock.write', 'Vaccines that will run out or expire unused')
  @Get('vaccines')
  vaccines() {
    return this.warnings.vaccines();
  }
}

@Module({ imports: [VaccinesModule], controllers: [WarningsController], providers: [WarningsService] })
export class WarningsModule {}
