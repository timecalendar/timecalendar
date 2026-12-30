import { JobsOptions } from "bullmq"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"

export const SEND_PUSH_JOB = "send_push"
export const SEND_PUSH_BATCH_JOB = "send_push_batch"

export type SendPushJobData = {
  subscriptionId: string
  token: string
  calendarIds?: string[]
  push: NotifyOptions
  /** Not sent after this time, in milliseconds since 1970. */
  sendBefore?: number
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
