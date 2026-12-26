import { getQueueToken } from "@nestjs/bullmq"
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import type { ObservableResult } from "@opentelemetry/api"
import type { Queue } from "bullmq"
import meter from "config/observability/meter"
import { ALL_QUEUE_NAMES } from "config/queues"

const STATES = [
  "waiting",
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
  private readonly observe = async (result: ObservableResult) => {
    try {
      await Promise.all(
        ALL_QUEUE_NAMES.map(async (queue) => {
          const counts = await this.moduleRef
            .get<Queue>(getQueueToken(queue), { strict: false })
            .getJobCounts(...STATES)
          for (const state of STATES)
            result.observe(counts[state] ?? 0, { queue, state })
        }),
      )
    } catch (error) {
      this.logger.warn(`The queues were not counted: ${String(error)}`)
    }
  }

  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit() {
    this.gauge.addCallback(this.observe)
  }

  onModuleDestroy() {
    this.gauge.removeCallback(this.observe)
  }
}
