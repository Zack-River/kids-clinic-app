import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Can, Public, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { PatientsService } from './patients.service.js';
import { consentWording } from './consent-wording.js';
import { ConsentsService } from './consents.service.js';
import {
  Archive,
  PatientInput,
  PatientSearch,
  PatientUpdate,
  ConsentInput,
  GuardianLink,
  GuardianSearch,
  GuardianUpdate,
  HealthUpdate,
  LinkUpdate,
} from './families.schemas.js';
import { GuardiansService } from './guardians.service.js';

@Section('Families')
@Controller()
export class FamiliesController {
  constructor(
    private readonly patients: PatientsService,
    private readonly guardians: GuardiansService,
    private readonly consents: ConsentsService,
  ) {}

  @Can('family.read', 'Finds patients by name, phone or file number')
  @Get('patients')
  search(@Filters(PatientSearch) filters: PatientSearch) {
    return this.patients.search(filters);
  }

  @Can('family.write', 'Registers a patient with a guardian')
  @Post('patients')
  create(@Input(PatientInput) input: PatientInput, @Me() me: StaffActor) {
    return this.patients.create(me, input);
  }

  @Can('family.read', "Opens a patient's file, and logs it")
  @Get('patients/:id')
  open(@Id() id: number, @Me() me: StaffActor) {
    return this.patients.open(me, id);
  }

  @Can('family.write', "Changes a patient's details")
  @Patch('patients/:id')
  update(@Id() id: number, @Input(PatientUpdate) input: PatientUpdate, @Me() me: StaffActor) {
    return this.patients.update(me, id, input);
  }

  @Can('allergy', 'Changes long-term conditions and current medicines')
  @Patch('patients/:id/health')
  updateHealth(@Id() id: number, @Input(HealthUpdate) input: HealthUpdate, @Me() me: StaffActor) {
    return this.patients.updateHealth(me, id, input);
  }

  @Can('family.write', "Archives or restores a patient's file")
  @Post('patients/:id/archive')
  @HttpCode(200)
  archive(@Id() id: number, @Input(Archive) input: Archive, @Me() me: StaffActor) {
    return this.patients.archive(me, id, input);
  }

  @Can('family.write', 'Links another guardian to a patient')
  @Post('patients/:id/guardians')
  addGuardian(@Id() id: number, @Input(GuardianLink) input: GuardianLink, @Me() me: StaffActor) {
    return this.guardians.add(me, id, input);
  }

  @Can('family.write', "Changes a guardian's link, or makes it the main one")
  @Patch('patients/:id/guardians/:guardianId')
  updateLink(
    @Id() id: number,
    @Id('guardianId') guardianId: number,
    @Input(LinkUpdate) input: LinkUpdate,
    @Me() me: StaffActor,
  ) {
    return this.guardians.updateLink(me, id, guardianId, input);
  }

  @Can('family.write', 'Undoes a wrong link')
  @Delete('patients/:id/guardians/:guardianId')
  @HttpCode(204)
  unlink(@Id() id: number, @Id('guardianId') guardianId: number, @Me() me: StaffActor) {
    return this.guardians.unlink(me, id, guardianId);
  }

  @Can('family.write', 'Finds guardians by name or phone')
  @Get('guardians')
  searchGuardians(@Filters(GuardianSearch) { q }: GuardianSearch) {
    return this.guardians.search(q);
  }

  @Can('family.write', "Changes a guardian's details")
  @Patch('guardians/:id')
  updateGuardian(@Id() id: number, @Input(GuardianUpdate) input: GuardianUpdate, @Me() me: StaffActor) {
    return this.guardians.update(me, id, input);
  }

  @Public('The words a guardian agrees to')
  @Get('consent-wording')
  wording() {
    return consentWording;
  }

  @Can('family.read', "Lists a patient's consents")
  @Get('patients/:id/consents')
  listConsents(@Id() id: number) {
    return this.consents.list(id);
  }

  @Can('family.write', 'Records a consent')
  @Post('patients/:id/consents')
  give(@Id() id: number, @Input(ConsentInput) input: ConsentInput, @Me() me: StaffActor) {
    return this.consents.give(me, id, input);
  }

  @Can('family.write', 'Withdraws a consent')
  @Post('consents/:id/withdraw')
  @HttpCode(204)
  withdraw(@Id() id: number, @Me() me: StaffActor) {
    return this.consents.withdraw(me, id);
  }
}
