export const DATA_RETENTION_JOB = "data_retention"

export const DATA_RETENTION_BATCH_SIZE = 500
export const DATA_RETENTION_MAX_BATCHES_PER_POLICY = 200

export type RetentionPolicyName =
  | "inactive_calendars"
  | "calendar_logs"
  | "calendar_failures"
  | "migration_reports"
  | "stale_notification_subscriptions"
  | "revoked_fcm_tokens"
