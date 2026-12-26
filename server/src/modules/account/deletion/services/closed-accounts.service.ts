import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common"
import { ACCOUNT_METRICS } from "config/observability/account-metrics"
import meter from "config/observability/meter"
import { oneAtATime } from "config/observability/one-at-a-time"
import { describeSafely } from "modules/account/deletion/outside/outside-error"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"

/** What the server remembers of the deleted accounts. */
@Injectable()
export class ClosedAccountsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ClosedAccountsService.name)
  private readonly pendingAge = meter.createObservableGauge(
    ACCOUNT_METRICS.deletionPendingAge,
    {
      description:
        "Age of the oldest deletion that is not finished, 0 when all are",
      unit: "s",
    },
  )
  private readonly observe = oneAtATime(this.logger, async (result) => {
    try {
      result.observe(await this.getPendingAge())
    } catch (error) {
      this.logger.warn(
        `The age of the deletions was not read: ${describeSafely(error)}`,
      )
    }
  })

  constructor(private readonly repository: AccountDeletionRepository) {}

  onModuleInit() {
    this.pendingAge.addCallback(this.observe)
  }

  onModuleDestroy() {
    this.pendingAge.removeCallback(this.observe)
  }

  isClosed(id: string): Promise<boolean> {
    return this.repository.isClosed(id)
  }

  /** In seconds. */
  async getPendingAge(now = new Date()): Promise<number> {
    const oldest = await this.repository.findOldestUnfinishedDate()
    return oldest ? Math.max(0, (+now - +oldest) / 1000) : 0
  }
}
