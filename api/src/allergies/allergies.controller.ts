import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { AllergiesService, AllergyInput, Ending } from './allergies.service.js';

@Section('Allergies')
@Controller()
export class AllergiesController {
  constructor(private readonly allergies: AllergiesService) {}

  @Can('allergy', "Lists a patient's allergies, ended ones last")
  @Get('patients/:id/allergies')
  list(@Id() id: number) {
    return this.allergies.list(id);
  }

  @Can('allergy', 'Adds an allergy')
  @Post('patients/:id/allergies')
  add(@Id() id: number, @Input(AllergyInput) input: AllergyInput, @Me() me: StaffActor) {
    return this.allergies.add(me, id, input);
  }

  @Can('allergy', 'Says the family was asked about allergies today')
  @Post('patients/:id/allergies/reviewed')
  @HttpCode(204)
  review(@Id() id: number, @Me() me: StaffActor) {
    return this.allergies.review(me, id);
  }

  @Can('allergy', 'Ends an allergy with a reason')
  @Post('allergies/:id/end')
  @HttpCode(204)
  end(@Id() id: number, @Input(Ending) input: Ending, @Me() me: StaffActor) {
    return this.allergies.end(me, id, input);
  }

  @Can('allergy', 'Ingredients and drug families an allergy can name')
  @Get('allergy-choices')
  choices() {
    return this.allergies.choices();
  }
}
