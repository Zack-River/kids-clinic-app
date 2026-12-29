import { Controller, Get, Module, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Can, Section } from '../auth/access.js';
import { Filters } from '../common/input.js';
import { MoneyModule } from '../money/money.module.js';
import { Range } from '../money/money.schemas.js';
import { ReportsService } from './reports.service.js';

@Section('Reports')
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Can('report.read', 'Visits, missed visits, waiting time and income')
  @Get('reports/dashboard')
  dashboard(@Filters(Range) range: Range) {
    return this.reports.dashboard(range);
  }

  @Can('report.read', 'Money by day and in total')
  @Get('reports/money')
  money(@Filters(Range) range: Range) {
    return this.reports.money(range);
  }

  @Can('report.read', 'The same money as an Excel file')
  @Get('reports/money.csv')
  async file(@Filters(Range) range: Range, @Res({ passthrough: true }) reply: FastifyReply) {
    const { name, content } = await this.reports.file(range);
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="${name}"`);
    return content;
  }

  @Can('ledger.write', 'Other income and costs')
  @Get('ledger')
  entries(@Filters(Range) range: Range) {
    return this.reports.entries(range);
  }
}

@Module({ imports: [MoneyModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
