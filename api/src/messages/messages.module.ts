import { Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id } from '../common/input.js';
import { AppConfig } from '../config.js';
import { VaccinesModule } from '../vaccines/vaccines.module.js';
import { MessageFilter, MessagesService } from './messages.service.js';
import { RemindersService } from './reminders.service.js';
import { PretendSender, NoSender, Sender } from './sender.js';

@Section('Messages')
@Controller('messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Can('message.read', 'Reminders, waiting and sent')
  @Get()
  list(@Filters(MessageFilter) filter: MessageFilter) {
    return this.messages.list(filter);
  }

  @Can('message.read', 'Marks a reminder as given by phone')
  @Post(':id/done')
  @HttpCode(204)
  done(@Id() id: number, @Me() me: StaffActor) {
    return this.messages.markDone(me, id);
  }
}

@Module({
  imports: [VaccinesModule],
  controllers: [MessagesController],
  providers: [
    MessagesService,
    RemindersService,
    {
      provide: Sender,
      inject: [AppConfig],
      useFactory: ({ messages }: AppConfig): Sender => (messages === 'pretend' ? new PretendSender() : new NoSender()),
    },
  ],
  exports: [MessagesService, RemindersService, Sender],
})
export class MessagesModule {}
