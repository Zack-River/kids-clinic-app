import { Controller, Get, HttpCode, Module, Post, Put } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { CancelTest, OrdersService, OrderTests, Result, TestFilter, TestStep } from './orders.service.js';

@Section('Tests')
@Controller('tests')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Can('test.read', 'What waits for a result, or the tests of one patient')
  @Get()
  list(@Filters(TestFilter) filter: TestFilter) {
    return this.orders.list(filter);
  }

  @Can('test.order', 'Results that nobody has read, the critical ones first')
  @Get('unread')
  unread(@Me() me: StaffActor) {
    return this.orders.unread(me);
  }

  @Can('test.order', 'Orders tests for a patient')
  @Post()
  create(@Input(OrderTests) input: OrderTests, @Me() me: StaffActor) {
    return this.orders.create(me, input);
  }

  @Can('test.result', 'The sample or the picture is taken')
  @Post(':id/take')
  @HttpCode(204)
  take(@Id() id: number, @Input(TestStep) input: TestStep, @Me() me: StaffActor) {
    return this.orders.take(me, id, input);
  }

  @Can('test.result', 'Writes or corrects a result')
  @Put(':id/result')
  @HttpCode(204)
  finish(@Id() id: number, @Input(Result) input: Result, @Me() me: StaffActor) {
    return this.orders.finish(me, id, input);
  }

  @Can('test.order', 'A doctor has read the result')
  @Post(':id/read')
  @HttpCode(204)
  read(@Id() id: number, @Input(TestStep) input: TestStep, @Me() me: StaffActor) {
    return this.orders.read(me, id, input);
  }

  @Can('test.order', 'Cancels a test that has no result')
  @Post(':id/cancel')
  @HttpCode(204)
  cancel(@Id() id: number, @Input(CancelTest) input: CancelTest, @Me() me: StaffActor) {
    return this.orders.cancel(me, id, input);
  }
}

@Module({ controllers: [OrdersController], providers: [OrdersService] })
export class OrdersModule {}
