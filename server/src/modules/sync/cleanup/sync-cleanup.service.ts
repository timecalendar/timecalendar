import { Injectable, Logger } from "@nestjs/common"
import { subDays } from "date-fns"
import {
  RETENTION_ACCEPTED_CHANGES_DAYS,
  RETENTION_DELETED_ITEM_TEXTS_DAYS,
} from "config/constants"
import { CLEANUP_BATCH } from "modules/sync/cleanup/sync-cleanup.constants"
import { withoutContent } from "modules/sync/engine/sync-database-error"
import { SyncCleanupRepository } from "modules/sync/repositories/sync-cleanup.repository"

/** Two promises of the privacy page: they hold only while the job runs. */
@Injectable()
export class SyncCleanupService {
  private readonly logger = new Logger(SyncCleanupService.name)

  constructor(private readonly repository: SyncCleanupRepository) {}

  async run(now = new Date(), batch = CLEANUP_BATCH) {
    try {
      const blanked = await this.blankDeletedItems(now, batch)
      const forgotten = await this.forgetAcceptedChanges(now, batch)
      this.logger.log(
        `Sync cleanup: ${blanked} deleted items blanked, ${forgotten} accepted changes forgotten`,
      )
      return { blanked, forgotten }
    } catch (error) {
      throw withoutContent(error)
    }
  }

  private async blankDeletedItems(now: Date, batch: number) {
    const limit = subDays(now, RETENTION_DELETED_ITEM_TEXTS_DAYS)
    let blanked = 0
    while (true) {
      const accountId = await this.repository.findAccountToBlank(limit)
      if (accountId === null) return blanked
      blanked += await this.repository.blank(accountId, limit, now, batch)
    }
  }

  private async forgetAcceptedChanges(now: Date, batch: number) {
    const limit = subDays(now, RETENTION_ACCEPTED_CHANGES_DAYS)
    let forgotten = 0
    while (true) {
      const deleted = await this.repository.forget(limit, batch)
      forgotten += deleted
      if (deleted < batch) return forgotten
    }
  }
}
