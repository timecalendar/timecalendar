import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { Job } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import {
  SEND_PUSH_JOB,
  SendPushJobData,
} from "modules/notifier/jobs/send-push.constants"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"

@Injectable()
@JobProcessor({ name: SEND_PUSH_JOB, queue: NOTIFICATIONS_QUEUE })
export class SendPushJob implements JobProcessorInterface {
  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly subscriptionService: NotificationSubscriptionService,
  ) {}

  async process(job: Job<SendPushJobData>) {
    const { subscriptionId, token, calendarIds } = job.data
    const { wakesApp, ...plainPush } = job.data.push
    // Read right before sending: jobs wait here, up to an hour, while the
    // setting may be turned off.
    const push: NotifyOptions =
      wakesApp && BACKGROUND_REFRESH_ENABLED ? job.data.push : plainPush

    if (!push.notification) {
      // The message of every day only starts the app. A server that stopped
      // during a send leaves the job stalled, and may have sent it.
      if (!push.wakesApp || job.stalledCounter > 0) return
    }

    // Fail closed if source calendar IDs are missing so even a pre-deploy
    // queued job cannot disclose timetable details for a deleted calendar.
    if (!calendarIds || calendarIds.length === 0) return

    // Revalidate right before sending so a queued or retried job never delivers
    // timetable details after the user unsubscribed, rotated their token, or
    // deleted one of the source calendars.
    const stillEligible =
      await this.subscriptionService.isSubscriptionActiveWithToken(
        subscriptionId,
        token,
        calendarIds,
      )
    if (!stillEligible) return

    // notify() returns null on confirmed dead-token errors (unregistered or
    // invalid token): hard-delete the dead subscription and its FCM channel
    // instead of retaining or retrying it.
    const result = await this.firebaseService.notify(token, push)

    if (result === null) {
      await this.subscriptionService.deleteSubscription(subscriptionId)
    }
  }
}
