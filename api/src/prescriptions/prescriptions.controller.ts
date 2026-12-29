import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Can, Public, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { Cancel, CheckInput, Dispense, PrescriptionInput, TemplateInput } from './prescriptions.schemas.js';
import { PrescriptionsService } from './prescriptions.service.js';
import { TemplatesService } from './templates.service.js';

@Section('Prescriptions')
@Controller()
export class PrescriptionsController {
  constructor(
    private readonly prescriptions: PrescriptionsService,
    private readonly templates: TemplatesService,
  ) {}

  @Can('medical', 'Checks doses and allergies without saving')
  @Post('consultations/:id/prescriptions/check')
  @HttpCode(200)
  check(@Id() id: number, @Input(CheckInput) { items }: CheckInput) {
    return this.prescriptions.check(id, items);
  }

  @Can('medical', "Lists a note's prescriptions")
  @Get('consultations/:id/prescriptions')
  list(@Id() id: number) {
    return this.prescriptions.ofConsultation(id);
  }

  @Can('medical', 'Writes a prescription. Unsafe ones are refused or need a reason')
  @Post('consultations/:id/prescriptions')
  create(@Id() id: number, @Input(PrescriptionInput) input: PrescriptionInput, @Me() me: StaffActor) {
    return this.prescriptions.create(me, id, input);
  }

  @Can('medical', 'Fills a template for this patient, by weight')
  @Post('consultations/:id/templates/:templateId')
  @HttpCode(200)
  fill(@Id() id: number, @Id('templateId') templateId: number, @Me() me: StaffActor) {
    return this.prescriptions.fill(me, id, templateId);
  }

  @Can('medical', 'One prescription')
  @Get('prescriptions/:id')
  one(@Id() id: number) {
    return this.prescriptions.one(id);
  }

  @Can('medical', 'A prescription ready to print, with its QR code')
  @Get('prescriptions/:id/print')
  print(@Id() id: number) {
    return this.prescriptions.print(id);
  }

  @Can('medical', 'Marks a prescription as given out')
  @Post('prescriptions/:id/dispense')
  @HttpCode(204)
  dispense(@Id() id: number, @Input(Dispense) input: Dispense, @Me() me: StaffActor) {
    return this.prescriptions.dispense(me, id, input);
  }

  @Can('medical', 'Cancels a prescription and keeps it')
  @Post('prescriptions/:id/cancel')
  @HttpCode(204)
  cancel(@Id() id: number, @Input(Cancel) input: Cancel, @Me() me: StaffActor) {
    return this.prescriptions.cancel(me, id, input);
  }

  @Public('Says whether a scanned prescription is valid')
  @Get('verify/:code')
  verify(@Param('code', ParseUUIDPipe) code: string) {
    return this.prescriptions.verify(code);
  }

  @Can('medical', 'Your own share of prescriptions with an antibiotic, by month')
  @Get('my/antibiotic-rate')
  rate(@Me() me: StaffActor) {
    return this.prescriptions.antibioticRate(me);
  }

  @Can('medical', 'Your templates')
  @Get('templates')
  listTemplates(@Me() me: StaffActor) {
    return this.templates.list(me);
  }

  @Can('medical', 'Adds a template')
  @Post('templates')
  addTemplate(@Input(TemplateInput) input: TemplateInput, @Me() me: StaffActor) {
    return this.templates.save(me, input);
  }

  @Can('medical', 'Replaces a template')
  @Put('templates/:id')
  saveTemplate(@Id() id: number, @Input(TemplateInput) input: TemplateInput, @Me() me: StaffActor) {
    return this.templates.save(me, input, id);
  }

  @Can('medical', 'Deletes a template')
  @Delete('templates/:id')
  @HttpCode(204)
  removeTemplate(@Id() id: number, @Me() me: StaffActor) {
    return this.templates.remove(me, id);
  }
}
