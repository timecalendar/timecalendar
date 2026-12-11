import { Injectable, Logger } from "@nestjs/common"
import {
  RETENTION_CALENDAR_FAILURES_DAYS,
  RETENTION_CALENDAR_LOGS_DAYS,
  RETENTION_INACTIVE_CALENDARS_DAYS,
  RETENTION_MIGRATION_REPORTS_DAYS,
  RETENTION_REVOKED_FCM_TOKENS_DAYS,
  RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS,
} from "config/constants"
import { subDays } from "date-fns"
import {
  DATA_RETENTION_BATCH_SIZE,
  DATA_RETENTION_MAX_BATCHES_PER_POLICY,
  RetentionPolicyName,
} from "modules/data-retention/data-retention.constants"
import { DataRetentionRepository } from "modules/data-retention/repositories/data-retention.repository"
import { DataRetentionMetricsService } from "modules/data-retention/services/data-retention-metrics.service"

export type RetentionPolicy = {
  readonly name: RetentionPolicyName
  readonly retentionDays: number
  readonly deleteBatch: (cutoff: Date, limit: number) => Promise<number>
}

export type RetentionPolicyRunResult = {
  policy: RetentionPolicyName
  retentionDays: number
  cutoff: Date
  deletedRows: number
  batches: number
  hitBatchCap: boolean
  durationMs: number
  error?: unknown
}

export type DataRetentionRunOptions = {
  now?: Date
  batchSize?: number
  maxBatchesPerPolicy?: number
}

@Injectable()
export class DataRetentionService {
  private readonly logger = new Logger(DataRetentionService.name)
  private readonly policies: readonly RetentionPolicy[]

  constructor(
    private readonly repository: DataRetentionRepository,
    private readonly metrics: DataRetentionMetricsService,
  ) {
    this.policies = [
      {
        name: "inactive_calendars",
        retentionDays: RETENTION_INACTIVE_CALENDARS_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteInactiveCalendarsBatch(cutoff, limit),
      },
      {
        name: "calendar_logs",
        retentionDays: RETENTION_CALENDAR_LOGS_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteOldCalendarLogsBatch(cutoff, limit),
      },
      {
        name: "calendar_failures",
        retentionDays: RETENTION_CALENDAR_FAILURES_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteOldCalendarFailuresBatch(cutoff, limit),
      },
      {
        name: "migration_reports",
        retentionDays: RETENTION_MIGRATION_REPORTS_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteOldMigrationReportsBatch(cutoff, limit),
      },
      {
        name: "stale_notification_subscriptions",
        retentionDays: RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteStaleNotificationSubscriptionsBatch(
            cutoff,
            limit,
          ),
      },
      {
        name: "revoked_fcm_tokens",
        retentionDays: RETENTION_REVOKED_FCM_TOKENS_DAYS,
        deleteBatch: (cutoff, limit) =>
          this.repository.deleteExpiredRevokedFcmTokensBatch(cutoff, limit),
      },
    ]
  }

  getPolicies(): readonly Pick<RetentionPolicy, "name" | "retentionDays">[] {
    return this.policies.map(({ name, retentionDays }) => ({
      name,
      retentionDays,
    }))
  }

  async runAll(
    options: DataRetentionRunOptions = {},
  ): Promise<RetentionPolicyRunResult[]> {
    const now = options.now ?? new Date()
    const batchSize = options.batchSize ?? DATA_RETENTION_BATCH_SIZE
    const maxBatchesPerPolicy =
      options.maxBatchesPerPolicy ?? DATA_RETENTION_MAX_BATCHES_PER_POLICY

    const results: RetentionPolicyRunResult[] = []
    const failures: { policy: RetentionPolicyName; error: unknown }[] = []

    for (const policy of this.policies) {
      const result = await this.runPolicy(
        policy,
        now,
        batchSize,
        maxBatchesPerPolicy,
      )
      results.push(result)
      if (result.error !== undefined) {
        failures.push({ policy: policy.name, error: result.error })
      }
    }

    if (failures.length > 0) {
      const details = failures
        .map((f) => `${f.policy}: ${String(f.error)}`)
        .join("; ")
      throw new Error(`Data retention failed for policies: ${details}`)
    }

    return results
  }

  private async runPolicy(
    policy: RetentionPolicy,
    now: Date,
    batchSize: number,
    maxBatchesPerPolicy: number,
  ): Promise<RetentionPolicyRunResult> {
    const cutoff = subDays(now, policy.retentionDays)
    const startedAt = performance.now()
    let deletedRows = 0
    let batches = 0
    let hitBatchCap = false

    try {
      while (batches < maxBatchesPerPolicy) {
        const deleted = await policy.deleteBatch(cutoff, batchSize)
        batches += 1
        deletedRows += deleted
        if (deleted < batchSize) {
          break
        }
        if (batches === maxBatchesPerPolicy) {
          hitBatchCap = true
        }
      }

      const durationMs = performance.now() - startedAt
      this.metrics.recordPolicyRun(
        policy.name,
        deletedRows,
        durationMs,
        "success",
      )
      this.logger.log(
        `Retention policy "${policy.name}" deleted ${deletedRows} rows in ${batches} batch(es) (${durationMs.toFixed(1)}ms, cutoff=${cutoff.toISOString()}${hitBatchCap ? ", hit batch cap" : ""})`,
      )

      return {
        policy: policy.name,
        retentionDays: policy.retentionDays,
        cutoff,
        deletedRows,
        batches,
        hitBatchCap,
        durationMs,
      }
    } catch (error) {
      const durationMs = performance.now() - startedAt
      this.metrics.recordPolicyRun(
        policy.name,
        deletedRows,
        durationMs,
        "error",
      )
      this.logger.error(
        `Retention policy "${policy.name}" failed after deleting ${deletedRows} rows: ${String(error)}`,
      )
      return {
        policy: policy.name,
        retentionDays: policy.retentionDays,
        cutoff,
        deletedRows,
        batches,
        hitBatchCap,
        durationMs,
        error,
      }
    }
  }
}
