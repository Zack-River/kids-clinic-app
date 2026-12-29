import { Controller, Get, Module } from '@nestjs/common';
import { z } from 'zod';
import { Can, Section } from '../auth/access.js';
import { Filters, queryId } from '../common/input.js';
import { DayService } from './day.service.js';

const FitFilter = z.object({ doctorId: queryId, day: z.iso.date(), serviceId: queryId.optional() });
type FitFilter = z.infer<typeof FitFilter>;

@Section('Today')
@Controller('day')
export class DayController {
  constructor(private readonly day: DayService) {}

  @Can('visit.read', 'When each patient of today will be called, and when each doctor finishes')
  @Get()
  today() {
    return this.day.today();
  }

  @Can('visit.write', 'Better times for families still at home, when a doctor runs late')
  @Get('plans')
  plans() {
    return this.day.plans();
  }

  @Can('visit.write', 'The best times for one more patient, with what each would cost the others')
  @Get('fits')
  fits(@Filters(FitFilter) { doctorId, day, serviceId }: FitFilter) {
    return this.day.fits(doctorId, day, serviceId);
  }

  @Can('report.read', 'How close the predictions of the last month came')
  @Get('quality')
  quality() {
    return this.day.quality();
  }
}

@Module({ controllers: [DayController], providers: [DayService], exports: [DayService] })
export class DayModule {}
