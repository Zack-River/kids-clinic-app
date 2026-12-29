import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Alerts } from '../common/alerts.js';
import { AppConfig } from '../config.js';
import { ResetService } from '../demo/reset.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { RemindersService } from '../messages/reminders.service.js';
import { BackupsService } from '../system/backups.service.js';

const minute = 60_000;

/** Work nobody waits for. The queue is in Redis, so a restart loses nothing, and one worker does each job. */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Jobs');
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly config: AppConfig,
    private readonly alerts: Alerts,
    private readonly reminders: RemindersService,
    private readonly messages: MessagesService,
    private readonly reset: ResetService,
    private readonly backups: BackupsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.runJobs) await this.start();
  }

  async start(name = 'clinic', retryAfter = minute): Promise<Queue> {
    const connection = { url: this.config.redisUrl, maxRetriesPerRequest: null };
    const queue = new Queue(name, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: retryAfter },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    this.queue = queue;
    this.worker = new Worker(name, (job) => this.work(job), { connection });
    this.worker.on('error', (error) => this.logger.error(error.message));
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`${job?.name}: ${error.message}`);
      if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) this.alerts.send(`Job ${job.name} failed`);
    });

    const once = { attempts: 1 };
    await queue.upsertJobScheduler('prepare', { every: 15 * minute }, { name: 'prepare', opts: once });
    await queue.upsertJobScheduler('dispatch', { every: minute }, { name: 'dispatch', opts: once });
    await queue.upsertJobScheduler('watch', { every: 60 * minute }, { name: 'watch', opts: once });
    if (this.config.demo) {
      await queue.upsertJobScheduler(
        'reset',
        { pattern: '0 4 * * *', tz: this.config.timezone },
        { name: 'reset', opts: once },
      );
    } else {
      await queue.removeJobScheduler('reset');
    }
    return queue;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  private async work(job: Job<{ id: number }>): Promise<void> {
    if (job.name === 'prepare') await this.reminders.prepare();
    if (job.name === 'watch') await this.backups.watch();
    if (job.name === 'reset') await this.reset.run();
    if (job.name === 'send') await this.messages.send(job.data.id, job.attemptsMade + 1 >= (job.opts.attempts ?? 1));
    if (job.name === 'dispatch') {
      const ids = await this.messages.due();
      // One job for each message: a repeat with the same id is ignored, and one failure stops no other.
      await this.queue!.addBulk(ids.map((id) => ({ name: 'send', data: { id }, opts: { jobId: `message-${id}` } })));
    }
  }
}
