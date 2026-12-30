import {
  JobProcessor,
  JobProcessorInterface,
  QueueBulkJob,
  QueueService,
} from "@lyrolab/nest-shared/queue"
import { getQueueToken } from "@nestjs/bullmq"
import { Injectable } from "@nestjs/common"
import { ModuleRef } from "@nestjs/core"
import { Job, JobsOptions, Queue } from "bullmq"
import { createHash } from "node:crypto"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import {
  BackgroundSubscription,
  hashFcmToken,
} from "modules/notification-subscription/repositories/notification-subscription.repository"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import {
  SEND_PUSH_BATCH_JOB,
  SendPushBatchJobData,
} from "modules/notifier/jobs/send-push.constants"
import { buildDailyRefreshPush } from "modules/notifier/notifiers/fcm-push-builder"
import { now } from "modules/shared/dates/now"

export const DAILY_REFRESH_JOB = "daily_refresh"
/**
 * In UTC: from 5:00 in Paris in winter, 6:00 in summer. The second run only
 * finds something to do when the first one failed or no server was there.
 */
export const DAILY_REFRESH_CRON = "0,30 4 * * *"
/** No message leaves after it, whenever its run started. */
export const DAILY_REFRESH_END_HOUR = 5
export const DAILY_REFRESH_SPREAD_MS = 60 * 60 * 1000
export const DAILY_REFRESH_PAGE_SIZE = 500
/** Number of devices grouped per `send_push_batch` BullMQ job & FCM multicast. */
export const DAILY_REFRESH_BATCH_SIZE = 50
const DAILY_REFRESH_DEDUP_TTL_MS = 24 * 60 * 60 * 1000

export type DailyRefreshJobData = { afterId?: string }

type RedisPipelineLike = {
  set: (
    key: string,
    value: string,
    px: "PX",
    ttlMs: number,
    nx: "NX",
  ) => RedisPipelineLike
  exec: () => Promise<Array<[Error | null, unknown]> | null>
}

type RedisClientLike = {
  pipeline: () => RedisPipelineLike
}

/**
 * Sends each phone that refreshes in the background one message a day, which
 * shows nothing, so that a week without a change does not look like old data.
 * One page for each job, so that an alert never waits for all of them.
 */
@Injectable()
@JobProcessor({
  name: DAILY_REFRESH_JOB,
  cron: BACKGROUND_REFRESH_ENABLED ? DAILY_REFRESH_CRON : undefined,
  queue: NOTIFICATIONS_QUEUE,
})
export class DailyRefreshJob implements JobProcessorInterface {
  constructor(
    private readonly queueService: QueueService,
    private readonly subscriptionService: NotificationSubscriptionService,
    private readonly moduleRef: ModuleRef,
  ) {}

  async process({ data }: Job<DailyRefreshJobData>) {
    if (!BACKGROUND_REFRESH_ENABLED) return

    const at = now()
    const end = new Date(at).setUTCHours(DAILY_REFRESH_END_HOUR, 0, 0, 0)
    if (at.getTime() >= end) return

    const page = await this.subscriptionService.findRefreshingInBackground(
      data.afterId ?? null,
      DAILY_REFRESH_PAGE_SIZE,
    )

    const day = at.toISOString().slice(0, 10)
    const unclaimed = await this.claimDailyTokens(page, day)

    if (unclaimed.length > 0) {
      const push = buildDailyRefreshPush()
      const bulkJobs: QueueBulkJob[] = []
      for (let i = 0; i < unclaimed.length; i += DAILY_REFRESH_BATCH_SIZE) {
        const chunk = unclaimed.slice(i, i + DAILY_REFRESH_BATCH_SIZE)
        const batchHash = createHash("sha256")
          .update(chunk.map(({ token }) => hashFcmToken(token)).join(","))
          .digest("hex")
          .slice(0, 32)
        bulkJobs.push({
          name: SEND_PUSH_BATCH_JOB,
          data: {
            recipients: chunk.map(({ subscriptionId, token, calendarIds }) => ({
              subscriptionId,
              token,
              calendarIds,
            })),
            push,
            sendBefore: end,
          } satisfies SendPushBatchJobData,
          opts: {
            ...afterTheAlerts,
            delay: randomDelay(at.getTime(), end),
            // Once a day per batch (paired with per-phone token dedup above).
            deduplication: {
              id: `${DAILY_REFRESH_JOB}-${day}-${batchHash}`,
              ttl: DAILY_REFRESH_DEDUP_TTL_MS,
            },
          },
        })
      }

      // BullMQ's `addBulk` uses a non-transactional pipeline, so a partial
      // failure or timeout can leave earlier batches already enqueued. Keep
      // the per-token claims intact on error rather than deleting them and
      // risking duplicate daily pushes on the 04:30 run.
      await this.queueService.addBulk(bulkJobs)
    }

    if (page.length < DAILY_REFRESH_PAGE_SIZE) return
    await this.queueService.add(
      DAILY_REFRESH_JOB,
      {
        afterId: page[page.length - 1].subscriptionId,
      } satisfies DailyRefreshJobData,
      // The rest of the phones depend on it, and a page read twice sends nothing twice.
      {
        ...afterTheAlerts,
        attempts: 3,
        backoff: { type: "fixed", delay: 1000 },
      },
    )
  }

  private getNotificationsQueue(): Queue | null {
    try {
      return (
        this.moduleRef.get<Queue>(getQueueToken(NOTIFICATIONS_QUEUE), {
          strict: false,
        }) ?? null
      )
    } catch {
      return null
    }
  }

  /**
   * Atomically claims each FCM token once per UTC day in Redis (scoped to the
   * BullMQ queue prefix) so a re-subscribed phone or shifted page between the
   * 04:00 and 04:30 runs never receives a duplicate daily refresh.
   */
  private async claimDailyTokens(
    page: BackgroundSubscription[],
    day: string,
  ): Promise<BackgroundSubscription[]> {
    if (page.length === 0) return []

    const queue = this.getNotificationsQueue()
    if (!queue) {
      return page
    }

    const redis = (await queue.client) as unknown as RedisClientLike
    const prefix = queue.opts.prefix ?? "bull"
    const keys = page.map(
      ({ token }) =>
        `${prefix}:${NOTIFICATIONS_QUEUE}:daily-refresh-dedup:${day}:${hashFcmToken(token)}`,
    )
    const pipe = redis.pipeline()
    for (let i = 0; i < keys.length; i++) {
      pipe.set(keys[i], "1", "PX", DAILY_REFRESH_DEDUP_TTL_MS, "NX")
    }
    const results = await pipe.exec()
    if (!results) {
      throw new Error("Redis pipeline aborted while claiming daily push tokens")
    }

    const items: BackgroundSubscription[] = []
    for (let i = 0; i < page.length; i++) {
      const entry = results[i]
      if (!entry) {
        throw new Error(
          "Incomplete Redis pipeline response while claiming daily push tokens",
        )
      }
      if (entry[0]) {
        throw entry[0]
      }
      if (entry[1] === "OK") {
        items.push(page[i])
      }
    }
    return items
  }
}

/** Phones must not all call the server in the same minute. */
const randomDelay = (at: number, end: number) => {
  const start = Math.max(at, end - DAILY_REFRESH_SPREAD_MS)
  return Math.floor(start - at + Math.random() * (end - start))
}

const afterTheAlerts: JobsOptions = {
  // A job without a priority, so an alert, goes first.
  priority: 1,
  // No second try: it could be a second message, and there is one tomorrow.
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 },
}
