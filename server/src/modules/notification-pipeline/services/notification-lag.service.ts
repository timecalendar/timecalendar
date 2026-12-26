import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common"
import type { ObservableResult } from "@opentelemetry/api"
import meter from "config/observability/meter"
import { NotificationOutboxRepository } from "modules/notification-pipeline/repositories/notification-outbox.repository"

/** Publishes how long the alerts of the students already wait. */
@Injectable()
export class NotificationLagService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationLagService.name)
  private readonly gauge = meter.createObservableGauge(
    "notification_outbox_oldest_age_seconds",
    {
      description:
        "Age of the oldest alert that is not sent yet, by frequency, 0 when all are",
      unit: "s",
    },
  )
  private readonly observe = async (result: ObservableResult) => {
    try {
      for (const [frequency, age] of await this.repository.findOldestAges())
        result.observe(age, { frequency })
    } catch (error) {
      this.logger.warn(
        `The age of the waiting alerts was not read: ${String(error)}`,
      )
    }
  }

  constructor(private readonly repository: NotificationOutboxRepository) {}

  onModuleInit() {
    this.gauge.addCallback(this.observe)
  }

  onModuleDestroy() {
    this.gauge.removeCallback(this.observe)
  }
}
