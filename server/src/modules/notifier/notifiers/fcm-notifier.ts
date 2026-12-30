import { QueueBulkJob, QueueService } from "@lyrolab/nest-shared/queue"
import {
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
  const push = buildCalendarChangedPush(payload)
  if (!push) return null

  const data: SendPushJobData = {
    subscriptionId: payload.subscriptionId,
    token: recipient.token,
    ...(payload.calendarIds && payload.calendarIds.length > 0
      ? { calendarIds: payload.calendarIds }
      : {}),
    push,
  }
  return {
    name: SEND_PUSH_JOB,
    data,
    opts: sendPushJobOptions,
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
