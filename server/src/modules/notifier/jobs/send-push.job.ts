import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable, Optional } from "@nestjs/common"
import { Job } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import {
  SEND_PUSH_JOB,
  SendPushJobData,
} from "modules/notifier/jobs/send-push.constants"
import {
  FCM_CALENDAR_DIGEST_ACTION,
  SCHEDULE_DIGEST_COLLAPSE_ID,
} from "modules/notifier/notifiers/fcm-push-builder"
import {
  PUSH_ANY_SCOPE,
  PUSH_DIGEST_SCOPE,
  PushDeliveryCoordinator,
} from "modules/notifier/services/push-delivery-coordinator"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import { now } from "modules/shared/dates/now"

@Injectable()
@JobProcessor({ name: SEND_PUSH_JOB, queue: NOTIFICATIONS_QUEUE })
export class SendPushJob implements JobProcessorInterface {
  private readonly fallbackCoordinator = new PushDeliveryCoordinator()

  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly subscriptionService: NotificationSubscriptionService,
    @Optional()
    private readonly deliveryCoordinator?: PushDeliveryCoordinator,
  ) {}

  async process(job: Job<SendPushJobData>) {
    const {
      subscriptionId,
      token,
      calendarIds,
      push,
      sendBefore,
      orderingKey,
    } = job.data
    const isSilent = !push.notification

    // A server that stopped during a send leaves the job stalled, and may have
    // sent the message: to miss a day is accepted, to send it twice is worse.
    if (isSilent && job.stalledCounter > 0) return

    // Fail closed if source calendar IDs are missing so even a pre-deploy
    // queued job cannot disclose timetable details for a deleted calendar.
    if (!calendarIds || calendarIds.length === 0) return

    const deliver = async (): Promise<boolean> => {
      // Revalidate right before sending so a queued or retried job never delivers
      // timetable details after the user unsubscribed, rotated their token, or
      // deleted one of the source calendars.
      const subscription = await this.subscriptionService.findActiveWithToken(
        subscriptionId,
        token,
        calendarIds,
      )
      if (!subscription) return false

      const wakesApp =
        BACKGROUND_REFRESH_ENABLED && subscription.refreshesInBackground
      // A silent message only starts the app.
      if (isSilent && !wakesApp) return false
      if (sendBefore !== undefined && now().getTime() >= sendBefore)
        return false

      // notify() returns null on confirmed dead-token errors (unregistered or
      // invalid token): hard-delete the dead subscription and its FCM channel
      // instead of retaining or retrying it.
      const result = await this.firebaseService.notify(
        token,
        wakesApp ? { ...push, wakesApp } : push,
      )

      if (result === null) {
        await this.subscriptionService.deleteSubscription(subscriptionId)
        return false
      }
      return true
    }

    if (!isSilent && orderingKey) {
      const isDigest =
        push.data?.action === FCM_CALENDAR_DIGEST_ACTION ||
        push.collapseId === SCHEDULE_DIGEST_COLLAPSE_ID
      const scopeKey = isDigest
        ? PUSH_DIGEST_SCOPE
        : (push.collapseId ?? PUSH_ANY_SCOPE)
      const coordinator = this.deliveryCoordinator ?? this.fallbackCoordinator
      await coordinator.runOrderedDelivery(
        { subscriptionId, scopeKey, orderingKey },
        deliver,
      )
      return
    }

    await deliver()
  }
}
