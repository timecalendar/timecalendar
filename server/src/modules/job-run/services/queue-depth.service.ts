import { getQueueToken } from "@nestjs/bullmq"
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import type { Queue } from "bullmq"
import meter from "config/observability/meter"
import { oneAtATime } from "config/observability/one-at-a-time"
import { ALL_QUEUE_NAMES } from "config/queues"

const STATES = [
  "waiting",
  "paused",
  "prioritized",
  "delayed",
  "active",
  "failed",
] as const

/**
 * How many jobs each queue holds. Every pod reads the same Redis, so take
 * `max by (queue, state)`. `delayed` also holds the next run of each cron.
 */
@Injectable()
export class QueueDepthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueDepthService.name)
  private readonly gauge = meter.createObservableGauge("queue_jobs", {
    description: "Jobs that a queue holds now, by state",
    unit: "{jobs}",
  })
  // One reader per queue: a queue that does not answer hides no other.
  private readonly observers = ALL_QUEUE_NAMES.map((queue) =>
    oneAtATime(this.logger, async (result) => {
      const counts = await this.moduleRef
        .get<Queue>(getQueueToken(queue), { strict: false })
        .getJobCounts(...STATES)
      for (const state of STATES)
        result.observe(counts[state] ?? 0, { queue, state })
    }),
  )

  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit() {
    for (const observe of this.observers) this.gauge.addCallback(observe)
  }

  onModuleDestroy() {
    for (const observe of this.observers) this.gauge.removeCallback(observe)
  }
}
