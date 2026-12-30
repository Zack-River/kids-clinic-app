import { Controller, Get, Module } from '@nestjs/common';
import { CacheService } from '../database/cache.service.js';
import { Can, Section } from '../auth/access.js';
import { VaccinesModule } from '../vaccines/vaccines.module.js';
import { WarningsService } from './warnings.service.js';

@Section('Early warnings')
@Controller('warnings')
export class WarningsController {
  constructor(
    private readonly warnings: WarningsService,
    private readonly cache: CacheService,
  ) {}

  @Can('measure', 'Patients whose growth leaves their own curve')
  @Get('growth')
  growth() {
    return this.cache.keep('growth', null, () => this.warnings.growth());
  }

  @Can('medical', 'Illnesses seen more often than usual')
  @Get('illness')
  illness() {
    return this.cache.keep('illness', null, () => this.warnings.illness());
  }

  @Can('stock.write', 'Vaccines that will run out or expire unused')
  @Get('vaccines')
  vaccines() {
    return this.cache.keep('vaccineNeed', null, () => this.warnings.vaccines());
  }
}

@Module({ imports: [VaccinesModule], controllers: [WarningsController], providers: [WarningsService] })
export class WarningsModule {}
