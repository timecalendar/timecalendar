import { QueueBulkJob, QueueService } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import {
  NotifierRecipient,
  NotifyUserOptions,
} from "modules/notifier/models/notifier"
import { Notifier } from "modules/notifier/models/notifier.interface"
import {
  buildFcmCalendarChangedJob,
  FcmNotifier,
} from "modules/notifier/notifiers/fcm-notifier"

@Injectable()
export class NotifierService {
  constructor(private readonly queueService: QueueService) {}

  private getNotifier(recipient: NotifierRecipient): Notifier {
    switch (recipient.type) {
      case "fcm":
        return new FcmNotifier(this.queueService, recipient)
      default:
        throw new Error("Notifier type not found")
    }
  }

  notifyUser(options: NotifyUserOptions) {
    const { recipient, data } = options
    const notifier = this.getNotifier(recipient)

    switch (data.type) {
      case "calendar_changed":
        return notifier.onCalendarChanged(data.payload)
      default:
        throw new Error("Action not found")
    }
  }

  async notifyUsers(optionsList: NotifyUserOptions[]): Promise<void> {
    const jobs: QueueBulkJob[] = []

    for (const { recipient, data } of optionsList) {
      switch (recipient.type) {
        case "fcm": {
          switch (data.type) {
            case "calendar_changed": {
              const job = buildFcmCalendarChangedJob(recipient, data.payload)
              if (job) jobs.push(job)
              break
            }
            default:
              throw new Error("Action not found")
          }
          break
        }
        default:
          throw new Error("Notifier type not found")
      }
    }

    if (jobs.length > 0) {
      await this.queueService.addBulk(jobs)
    }
  }
}
