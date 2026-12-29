import { Controller, Get } from '@nestjs/common';
import { z } from 'zod';
import { Can, Section } from '../auth/access.js';
import { Filters, paging, queryId } from '../common/input.js';
import { DatabaseService } from '../database/database.service.js';

const Search = z.object({
  type: z.string().max(40).optional(),
  id: queryId.optional(),
  userId: queryId.optional(),
  ...paging,
});

@Section('Change log')
@Controller('audit')
export class AuditController {
  constructor(private readonly database: DatabaseService) {}

  @Can('audit.read', 'Who changed what, newest first')
  @Get()
  async list(@Filters(Search) { type, id, userId, before, size }: z.infer<typeof Search>) {
    const rows = await this.database.auditLog.findMany({
      where: { subjectType: type, subjectId: id, userId, id: before ? { lt: before } : undefined },
      orderBy: { id: 'desc' },
      take: size,
    });
    return rows.map((row) => ({ ...row, id: Number(row.id) }));
  }
}
