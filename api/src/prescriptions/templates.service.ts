import { Injectable } from '@nestjs/common';
import type { StaffActor } from '../auth/actor.js';
import { notFound } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';
import type { TemplateInput } from './prescriptions.schemas.js';

/** A doctor's own usual treatments. They hold no patient, so they may be deleted. */
@Injectable()
export class TemplatesService {
  constructor(private readonly database: DatabaseService) {}

  list(actor: StaffActor) {
    return this.database.prescriptionTemplate.findMany({
      where: { doctorId: actor.id },
      include: {
        items: {
          include: { medicine: { select: { name: true, form: true, strengthLabel: true } } },
          orderBy: { position: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async save(actor: StaffActor, { items, ...input }: TemplateInput, id?: number) {
    return this.database.write(async (tx) => {
      if (id) {
        const saved = await tx.prescriptionTemplate.updateMany({ where: { id, doctorId: actor.id }, data: input });
        if (!saved.count) throw notFound();
        await tx.prescriptionTemplateItem.deleteMany({ where: { templateId: id } });
      }
      const templateId = id ?? (await tx.prescriptionTemplate.create({ data: { ...input, doctorId: actor.id } })).id;
      await tx.prescriptionTemplateItem.createMany({
        data: items.map((item, index) => ({ ...item, templateId, position: index + 1 })),
      });
      return { id: templateId };
    });
  }

  async remove(actor: StaffActor, id: number): Promise<void> {
    await this.database.write(async (tx) => {
      await tx.prescriptionTemplateItem.deleteMany({ where: { template: { id, doctorId: actor.id } } });
      const removed = await tx.prescriptionTemplate.deleteMany({ where: { id, doctorId: actor.id } });
      if (!removed.count) throw notFound();
    });
  }
}
