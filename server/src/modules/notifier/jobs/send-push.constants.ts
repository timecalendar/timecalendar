import { createHash } from "node:crypto"
import { JobsOptions } from "bullmq"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"

export const SEND_PUSH_JOB = "send_push"
export const SEND_PUSH_BATCH_JOB = "send_push_batch"

/**
 * Deduplication TTL for outbox-driven `send_push` jobs. Survives
 * `removeOnComplete: true` so a partial `addBulk` failure + PostgreSQL
 * transaction rollback never duplicates already-enqueued pushes on replay.
 */
export const SEND_PUSH_DEDUPLICATION_TTL_MS = 24 * 60 * 60 * 1000

const ORDER_KEY_WIDTH = 18

const padMicros = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith("-")) {
    return "0".repeat(ORDER_KEY_WIDTH)
  }
  return trimmed.padStart(ORDER_KEY_WIDTH, "0")
}

export const buildPushOrderingKey = (
  outboxCreatedAtUs: string,
  logCreatedAtUs: string,
): string => `${padMicros(outboxCreatedAtUs)}:${padMicros(logCreatedAtUs)}`

export const buildPushDeduplicationId = (
  subscriptionId: string,
  outboxRowIds: readonly string[],
): string => {
  const canonicalRowIds = Array.from(new Set(outboxRowIds)).sort()
  const digest = createHash("sha256")
    .update(subscriptionId)
    .update("\0")
    .update(canonicalRowIds.join(","))
    .digest("hex")
    .slice(0, 32)
  return `${SEND_PUSH_JOB}-outbox-${digest}`
}

export type SendPushJobData = {
  subscriptionId: string
  token: string
  calendarIds?: string[]
  push: NotifyOptions
  /** Not sent after this time, in milliseconds since 1970. */
  sendBefore?: number
  /** Monotonic ordering key (`outboxUs:logUs`) for per-subscription delivery ordering. */
  orderingKey?: string
}

export type SendPushBatchRecipient = {
  subscriptionId: string
  token: string
  calendarIds?: string[]
}

export type SendPushBatchJobData = {
  recipients: SendPushBatchRecipient[]
  push: NotifyOptions
  /** Not sent after this time, in milliseconds since 1970. */
  sendBefore?: number
}

/** Messages about changes. For the daily one: `daily-refresh.job.ts`. */
export const sendPushJobOptions: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 60_000 },
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 },
}
