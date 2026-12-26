import {
  JobProcessor,
  JobProcessorInterface,
  QueueService,
} from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { JobsOptions } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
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
export const DAILY_REFRESH_SPREAD_MS = 60 * 60 * 1000
export const DAILY_REFRESH_PAGE_SIZE = 500

/**
 * Sends each phone that refreshes in the background one message a day, which
 * shows nothing, so that a week without a change does not look like old data.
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

  async process() {
    if (!BACKGROUND_REFRESH_ENABLED) return

    const day = now().toISOString().slice(0, 10)
    let afterId: string | null = null
    while (true) {
      const page = await this.subscriptionService.findRefreshingInBackground(
        afterId,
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
          } satisfies SendPushJobData,
          opts: dailyRefreshOptions(day, subscriptionId),
        })),
      )
      if (page.length < DAILY_REFRESH_PAGE_SIZE) return
      afterId = page[page.length - 1].subscriptionId
    }
  }
}

const dailyRefreshOptions = (
  day: string,
  subscriptionId: string,
): JobsOptions => ({
  // Phones must not all call the server in the same minute.
  delay: Math.floor(Math.random() * DAILY_REFRESH_SPREAD_MS),
  // Once a day for each phone, whatever server or run asks. A job id would not
  // do: it is free again once the job is done.
  deduplication: {
    id: `${DAILY_REFRESH_JOB}-${day}-${subscriptionId}`,
    ttl: 24 * 60 * 60 * 1000,
  },
  // A job without a priority, so an alert, goes first.
  priority: 1,
  // No second try: it could be a second message, and there is one tomorrow.
  attempts: 1,
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 },
})
