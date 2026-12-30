import { QueueBulkJob, QueueService } from "@lyrolab/nest-shared/queue"
import { JobsOptions } from "bullmq"
import {
  buildPushDeduplicationId,
  SEND_PUSH_DEDUPLICATION_TTL_MS,
  SEND_PUSH_JOB,
  SendPushJobData,
  sendPushJobOptions,
} from "modules/notifier/jobs/send-push.constants"
import {
  FcmNotifierRecipient,
  OnCalendarChangedPayload,
} from "modules/notifier/models/notifier"
import { Notifier } from "modules/notifier/models/notifier.interface"
import { buildCalendarChangedPush } from "modules/notifier/notifiers/fcm-push-builder"

export const buildFcmCalendarChangedJob = (
  recipient: FcmNotifierRecipient,
  payload: OnCalendarChangedPayload,
): QueueBulkJob | null => {
  const push =
    payload.precomputedPush !== undefined
      ? payload.precomputedPush
      : buildCalendarChangedPush(payload)
  if (!push) return null

  const data: SendPushJobData = {
    subscriptionId: payload.subscriptionId,
    token: recipient.token,
    ...(payload.calendarIds && payload.calendarIds.length > 0
      ? { calendarIds: payload.calendarIds }
      : {}),
    ...(payload.orderingKey ? { orderingKey: payload.orderingKey } : {}),
    push,
  }
  const opts: JobsOptions =
    payload.outboxRowIds && payload.outboxRowIds.length > 0
      ? {
          ...sendPushJobOptions,
          deduplication: {
            id: buildPushDeduplicationId(
              payload.subscriptionId,
              payload.outboxRowIds,
            ),
            ttl: SEND_PUSH_DEDUPLICATION_TTL_MS,
          },
        }
      : sendPushJobOptions

  return {
    name: SEND_PUSH_JOB,
    data,
    opts,
  }
}

export class FcmNotifier implements Notifier {
  constructor(
    private readonly queueService: QueueService,
    private readonly recipient: FcmNotifierRecipient,
  ) {}

  async onCalendarChanged(payload: OnCalendarChangedPayload): Promise<void> {
    const job = buildFcmCalendarChangedJob(this.recipient, payload)
    if (!job) return

    await this.queueService.add(job.name, job.data, job.opts)
  }
}
