import { Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import {
  CatalogueService,
  IngredientInput,
  MedicineInput,
  MedicineSearch,
  MedicineState,
  PairInput,
  RuleInput,
} from './catalogue.service.js';

@Section('Medicines and dose rules')
@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Can('catalogue.write', 'Finds medicines by name or ingredient')
  @Get('medicines')
  medicines(@Filters(MedicineSearch) { q }: MedicineSearch) {
    return this.catalogue.medicines(q);
  }

  @Can('catalogue.write', 'Lists the ingredients and their families')
  @Get('ingredients')
  ingredients() {
    return this.catalogue.ingredients();
  }

  @Can('catalogue.write', 'Adds an ingredient')
  @Post('ingredients')
  addIngredient(@Input(IngredientInput) input: IngredientInput, @Me() me: StaffActor) {
    return this.catalogue.addIngredient(me, input);
  }

  @Can('catalogue.write', 'Adds a medicine with its ingredients and strength')
  @Post('medicines')
  addMedicine(@Input(MedicineInput) input: MedicineInput, @Me() me: StaffActor) {
    return this.catalogue.addMedicine(me, input);
  }

  @Can('catalogue.write', 'Stops or restarts offering a medicine')
  @Patch('medicines/:id')
  @HttpCode(204)
  setMedicine(@Id() id: number, @Input(MedicineState) input: MedicineState, @Me() me: StaffActor) {
    return this.catalogue.setMedicine(me, id, input);
  }

  @Can('catalogue.write', 'Lists the dose rules and who approved them')
  @Get('dose-rules')
  rules() {
    return this.catalogue.rules();
  }

  @Can('rules.approve', 'Adds a dose rule, not yet approved')
  @Post('dose-rules')
  addRule(@Input(RuleInput) input: RuleInput, @Me() me: StaffActor) {
    return this.catalogue.addRule(me, input);
  }

  @Can('rules.approve', 'Changes a dose rule, which removes its approval')
  @Put('dose-rules/:id')
  @HttpCode(204)
  changeRule(@Id() id: number, @Input(RuleInput) input: RuleInput, @Me() me: StaffActor) {
    return this.catalogue.changeRule(me, id, input);
  }

  @Can('rules.approve', 'Approves a dose rule, so checks use it')
  @Post('dose-rules/:id/approve')
  @HttpCode(204)
  approveRule(@Id() id: number, @Me() me: StaffActor) {
    return this.catalogue.approveRule(me, id);
  }

  @Can('catalogue.write', 'Lists the medicines that harm together')
  @Get('medicine-pairs')
  pairs() {
    return this.catalogue.pairs();
  }

  @Can('rules.approve', 'Adds a pair that harms together, not yet approved')
  @Post('medicine-pairs')
  addPair(@Input(PairInput) input: PairInput, @Me() me: StaffActor) {
    return this.catalogue.addPair(me, input);
  }

  @Can('rules.approve', 'Changes a pair, which removes its approval')
  @Put('medicine-pairs/:id')
  @HttpCode(204)
  changePair(@Id() id: number, @Input(PairInput) input: PairInput, @Me() me: StaffActor) {
    return this.catalogue.changePair(me, id, input);
  }

  @Can('rules.approve', 'Approves a pair, so checks use it')
  @Post('medicine-pairs/:id/approve')
  @HttpCode(204)
  approvePair(@Id() id: number, @Me() me: StaffActor) {
    return this.catalogue.approvePair(me, id);
  }
}
