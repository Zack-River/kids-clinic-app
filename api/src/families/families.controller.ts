import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Can, Public, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { ChildrenService } from './children.service.js';
import { consentWording } from './consent-wording.js';
import { ConsentsService } from './consents.service.js';
import {
  Archive,
  ChildInput,
  ChildSearch,
  ChildUpdate,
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
    private readonly children: ChildrenService,
    private readonly guardians: GuardiansService,
    private readonly consents: ConsentsService,
  ) {}

  @Can('family.read', 'Finds children by name, phone or file number')
  @Get('children')
  search(@Filters(ChildSearch) filters: ChildSearch) {
    return this.children.search(filters);
  }

  @Can('family.write', 'Registers a child with a guardian')
  @Post('children')
  create(@Input(ChildInput) input: ChildInput, @Me() me: StaffActor) {
    return this.children.create(me, input);
  }

  @Can('family.read', "Opens a child's file, and logs it")
  @Get('children/:id')
  open(@Id() id: number, @Me() me: StaffActor) {
    return this.children.open(me, id);
  }

  @Can('family.write', "Changes a child's details")
  @Patch('children/:id')
  update(@Id() id: number, @Input(ChildUpdate) input: ChildUpdate, @Me() me: StaffActor) {
    return this.children.update(me, id, input);
  }

  @Can('allergy', 'Changes long-term conditions and current medicines')
  @Patch('children/:id/health')
  updateHealth(@Id() id: number, @Input(HealthUpdate) input: HealthUpdate, @Me() me: StaffActor) {
    return this.children.updateHealth(me, id, input);
  }

  @Can('family.write', "Archives or restores a child's file")
  @Post('children/:id/archive')
  @HttpCode(200)
  archive(@Id() id: number, @Input(Archive) input: Archive, @Me() me: StaffActor) {
    return this.children.archive(me, id, input);
  }

  @Can('family.write', 'Links another guardian to a child')
  @Post('children/:id/guardians')
  addGuardian(@Id() id: number, @Input(GuardianLink) input: GuardianLink, @Me() me: StaffActor) {
    return this.guardians.add(me, id, input);
  }

  @Can('family.write', "Changes a guardian's link, or makes it the main one")
  @Patch('children/:id/guardians/:guardianId')
  updateLink(
    @Id() id: number,
    @Id('guardianId') guardianId: number,
    @Input(LinkUpdate) input: LinkUpdate,
    @Me() me: StaffActor,
  ) {
    return this.guardians.updateLink(me, id, guardianId, input);
  }

  @Can('family.write', 'Undoes a wrong link')
  @Delete('children/:id/guardians/:guardianId')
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

  @Can('family.read', "Lists a child's consents")
  @Get('children/:id/consents')
  listConsents(@Id() id: number) {
    return this.consents.list(id);
  }

  @Can('family.write', 'Records a consent')
  @Post('children/:id/consents')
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
