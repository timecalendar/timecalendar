import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common"
import { emailToName } from "modules/contact/helpers/email-to-name"
import { SendMessageDto } from "modules/contact/models/dto/send-message.dto"
import {
  FEEDBACK_PROVIDER_TOKEN,
  FeedbackDeliveryError,
  type FeedbackProvider,
} from "modules/contact/providers/feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import { removeUndefinedValues } from "modules/shared/helpers/remove-undefined-values"

export const CONTACT_UNAVAILABLE_MESSAGE =
  "Contact service is temporarily unavailable. Please try again."

@Injectable()
export class ContactService {
  constructor(
    @Inject(FEEDBACK_PROVIDER_TOKEN)
    private readonly feedbackProvider: FeedbackProvider,
    private readonly metrics: ContactMetricsService,
  ) {}

  async sendMessage(message: SendMessageDto) {
    const provider = this.feedbackProvider.name
    try {
      await this.feedbackProvider.send({
        message: message.message,
        email: message.email,
        name: emailToName(message.email),
        data: removeUndefinedValues({
          schoolId: message.schoolId,
          schoolName: message.schoolName,
          gradeName: message.gradeName,
          calendarName: message.calendarName,
          deviceInfo: message.deviceInfo,
          calendarUrl: message.calendarUrl,
          calendarIds: message.calendarIds?.join(","),
        }),
      })
    } catch (error) {
      if (!(error instanceof FeedbackDeliveryError)) throw error

      this.metrics.add({ provider, result: "error", stage: error.stage })
      throw new ServiceUnavailableException(CONTACT_UNAVAILABLE_MESSAGE)
    }

    this.metrics.add({ provider, result: "success", stage: "complete" })
  }
}
