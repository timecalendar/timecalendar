import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common"
import { CalendarFailureRepository } from "modules/calendar-sync/repositories/calendar-failure.repository"
import { emailToName } from "modules/contact/helpers/email-to-name"
import { SendMessageDto } from "modules/contact/models/dto/send-message.dto"
import {
  FEEDBACK_PROVIDER_TOKEN,
  FeedbackDeliveryError,
  type FeedbackProvider,
} from "modules/contact/providers/feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import {
  isLoginCode,
  LOGIN_CODE,
  withoutLoginCodes,
} from "modules/shared/http/login-code"
import { removeUndefinedValues } from "modules/shared/helpers/remove-undefined-values"

export const CONTACT_UNAVAILABLE_MESSAGE =
  "Contact service is temporarily unavailable. Please try again."

/** What the feedback tool reads when a link has no site we can name. */
export const UNREADABLE_LINK = "unreadable link"
/** The `error` of a link kept because a student reported it. */
export const REPORTED_LINK_ERROR = "Reported from the contact form"
export const REPORTED_LINK_MAX_LENGTH = 2_048

const written = (text?: string) => text && withoutLoginCodes(text)

const siteOf = (link: string) => {
  if (isLoginCode(link)) return LOGIN_CODE
  try {
    return new URL(link).hostname || UNREADABLE_LINK
  } catch {
    return UNREADABLE_LINK
  }
}

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name)

  constructor(
    @Inject(FEEDBACK_PROVIDER_TOKEN)
    private readonly feedbackProvider: FeedbackProvider,
    private readonly metrics: ContactMetricsService,
    private readonly calendarFailures: CalendarFailureRepository,
  ) {}

  async sendMessage(message: SendMessageDto) {
    const provider = this.feedbackProvider.name
    const email = withoutLoginCodes(message.email)
    const link = message.calendarUrl?.trim()
    const linkReference =
      link && !isLoginCode(link) ? await this.keepLink(link) : undefined
    try {
      await this.feedbackProvider.send({
        message: withoutLoginCodes(message.message),
        email,
        name: emailToName(email),
        data: removeUndefinedValues({
          schoolId: message.schoolId,
          schoolName: written(message.schoolName),
          gradeName: written(message.gradeName),
          calendarName: written(message.calendarName),
          deviceInfo: message.deviceInfo,
          calendarSite: link ? siteOf(link) : undefined,
          linkReference,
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

  /**
   * The link of a calendar can open somebody's timetable, so it never leaves
   * our server. It is kept with the failed imports, and deleted with them.
   * Support finds it with the returned reference: see server/README.md.
   */
  private async keepLink(link: string) {
    try {
      const kept = await this.calendarFailures.create(
        link.slice(0, REPORTED_LINK_MAX_LENGTH),
        REPORTED_LINK_ERROR,
      )
      return kept?.id
    } catch (error) {
      // Only the name: the message of a database error can hold the link.
      const name = error instanceof Error ? error.name : "unknown error"
      this.logger.warn(`The link of a contact message was not kept: ${name}`)
      return undefined
    }
  }
}
