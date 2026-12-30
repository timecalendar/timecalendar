import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { Job } from "bullmq"
import { BACKGROUND_REFRESH_ENABLED } from "config/constants"
import { NOTIFICATIONS_QUEUE } from "config/queues"
import { FirebaseService } from "modules/firebase/services/firebase.service"
import { NotificationSubscriptionService } from "modules/notification-subscription/services/notification-subscription.service"
import {
  SEND_PUSH_BATCH_JOB,
  SendPushBatchJobData,
  SendPushBatchRecipient,
} from "modules/notifier/jobs/send-push.constants"
import { now } from "modules/shared/dates/now"

@Injectable()
@JobProcessor({ name: SEND_PUSH_BATCH_JOB, queue: NOTIFICATIONS_QUEUE })
export class SendPushBatchJob implements JobProcessorInterface {
  constructor(
    private readonly firebaseService: FirebaseService,
    private readonly subscriptionService: NotificationSubscriptionService,
  ) {}

  async process(job: Job<SendPushBatchJobData>) {
    const { recipients, push, sendBefore } = job.data
    const isSilent = !push.notification

    // A server that stopped during a send leaves the job stalled, and may have
    // sent the message: to miss a day is accepted, to send it twice is worse.
    if (isSilent && job.stalledCounter > 0) return
    if (sendBefore !== undefined && now().getTime() >= sendBefore) return
    if (!recipients || recipients.length === 0) return

    // Fail closed for any recipient lacking source calendarIds.
    const validCandidates: Array<
      SendPushBatchRecipient & { calendarIds: string[] }
    > = []
    for (let i = 0; i < recipients.length; i++) {
      const recipient = recipients[i]
      if (recipient.calendarIds && recipient.calendarIds.length > 0) {
        validCandidates.push(
          recipient as SendPushBatchRecipient & { calendarIds: string[] },
        )
      }
    }
    if (validCandidates.length === 0) return

    // Revalidate all recipients in one batched SQL query before sending.
    const activeById =
      await this.subscriptionService.findActiveWithTokens(validCandidates)

    if (sendBefore !== undefined && now().getTime() >= sendBefore) return

    const withWake: Array<{ subscriptionId: string; token: string }> = []
    const withoutWake: Array<{ subscriptionId: string; token: string }> = []

    for (let i = 0; i < validCandidates.length; i++) {
      const candidate = validCandidates[i]
      const active = activeById.get(candidate.subscriptionId)
      if (!active || active.token !== candidate.token) continue

      const wakesApp =
        BACKGROUND_REFRESH_ENABLED && active.refreshesInBackground
      if (isSilent && !wakesApp) continue

      if (wakesApp) {
        withWake.push({
          subscriptionId: candidate.subscriptionId,
          token: candidate.token,
        })
      } else {
        withoutWake.push({
          subscriptionId: candidate.subscriptionId,
          token: candidate.token,
        })
      }
    }

    const deadSubscriptionIds: string[] = []
    let firstTransientError: unknown

    const deliverGroup = async (
      group: Array<{ subscriptionId: string; token: string }>,
      wakesApp: boolean,
    ) => {
      if (group.length === 0) return
      const payload = wakesApp ? { ...push, wakesApp } : push
      const tokenToSubId = new Map<string, string>()
      const tokens: string[] = []
      for (let i = 0; i < group.length; i++) {
        tokenToSubId.set(group[i].token, group[i].subscriptionId)
        tokens.push(group[i].token)
      }

      const result = await this.firebaseService.sendMulticast(tokens, payload)
      for (let i = 0; i < result.invalidTokens.length; i++) {
        const subId = tokenToSubId.get(result.invalidTokens[i])
        if (subId) deadSubscriptionIds.push(subId)
      }
      if (!firstTransientError && result.failedTokens.length > 0) {
        firstTransientError = result.failedTokens[0].error
      }
    }

    try {
      await deliverGroup(withWake, true)
      await deliverGroup(withoutWake, false)
    } finally {
      if (deadSubscriptionIds.length > 0) {
        if (
          typeof this.subscriptionService.deleteSubscriptions === "function"
        ) {
          await this.subscriptionService.deleteSubscriptions(
            deadSubscriptionIds,
          )
        } else {
          await Promise.all(
            deadSubscriptionIds.map((id) =>
              this.subscriptionService.deleteSubscription(id),
            ),
          )
        }
      }
    }

    if (firstTransientError) {
      throw firstTransientError instanceof Error
        ? firstTransientError
        : new Error(
            typeof firstTransientError === "string"
              ? firstTransientError
              : "FCM multicast delivery failed",
          )
    }
  }
}
