import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { Job } from "bullmq"
import { NOTIFICATIONS_QUEUE } from "config/queues"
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
    const { subscriptionId, token, push } = job.data

    // Revalidate right before sending so a queued or retried job never delivers
    // timetable details after the user unsubscribed or deleted their token.
    const stillActive =
      await this.subscriptionService.isSubscriptionActiveWithToken(
        subscriptionId,
        token,
      )
    if (!stillActive) return

    // notify() returns null on terminal invalid-token errors (unregistered,
    // invalid token, mismatched credential): hard-delete the dead subscription
    // and its FCM channel instead of retaining or retrying it.
    const result = await this.firebaseService.notify(token, push)

    if (result === null) {
      await this.subscriptionService.deleteSubscription(subscriptionId)
    }
  }
}
