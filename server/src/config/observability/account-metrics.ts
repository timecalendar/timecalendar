/**
 * The names of every metric of accounts and sync, with their labels. The alerts
 * and the dashboard use these names too, so a change here is a change there.
 *
 * A label never holds an account id, an email, a token or an address.
 */
export const ACCOUNT_METRICS = {
  /** Counter. `route`, `outcome`. */
  accountRequests: "account_requests_total",
  /** Histogram. `route`, `outcome`. */
  accountRequestDuration: "account_request_duration_seconds",
  /** Gauge. */
  accounts: "accounts",
  /** Gauge. 0 when every deletion is finished. */
  deletionPendingAge: "account_deletion_pending_age_seconds",
  /** Counter. `outcome`, `platform`, `version`. */
  syncRequests: "sync_requests_total",
  /** Histogram. `outcome`. */
  syncDuration: "sync_duration_seconds",
  /** Counter. `kind`, `result`: the status of a result. */
  syncChanges: "sync_changes_total",
  /** Counter. `kind`, `reason`. */
  syncRefusals: "sync_refusals_total",
  /** Counter. `reason`. */
  syncFullDownloads: "sync_full_downloads_total",
  /** Gauge, published by the backup job and not by the server. */
  backupAge: "database_backup_age_seconds",
} as const

/**
 * `outcome` of a request. The alerts on failing sync count only `error`: a
 * pause on purpose, or a phone that is too old, wakes nobody up.
 */
export const REQUEST_OUTCOMES = [
  "ok",
  "error",
  "paused",
  "refused",
  "too_old",
  "deleted",
] as const
export type RequestOutcome = (typeof REQUEST_OUTCOMES)[number]

/** `reason` of a full download, as far as the server can tell. */
export const FULL_DOWNLOAD_REASONS = [
  /** The device named another epoch: the server was restored. */
  "other_epoch",
  /** The device is ahead of the counter: a restore somebody forgot to record. */
  "position_ahead",
  /** From position 0 for any other cause: a first sign-in, an update, a repair. */
  "from_start",
] as const
export type FullDownloadReason = (typeof FULL_DOWNLOAD_REASONS)[number]
