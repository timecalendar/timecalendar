import {
  JobProcessor,
  JobProcessorInterface,
  QueueService,
} from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { Job, JobsOptions } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { hashFcmToken } from "modules/notification-subscription/repositories/notification-subscription.repository"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import {
  SEND_PUSH_JOB,
  SendPushJobData,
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

export type DailyRefreshJobData = { afterId?: string }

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
    await this.queueService.addBulk(
      page.map(({ subscriptionId, token, calendarIds }) => ({
        name: SEND_PUSH_JOB,
        data: {
          subscriptionId,
          token,
          calendarIds,
          push: buildDailyRefreshPush(),
          sendBefore: end,
        } satisfies SendPushJobData,
        opts: {
          ...afterTheAlerts,
          delay: randomDelay(at.getTime(), end),
          // Once a day for each phone, also when it subscribed again. A job id
          // would not do: it is free again once the job is done.
          deduplication: {
            id: `${DAILY_REFRESH_JOB}-${at.toISOString().slice(0, 10)}-${hashFcmToken(token)}`,
            ttl: 24 * 60 * 60 * 1000,
          },
        },
      })),
    )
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
