import { Logger } from "@nestjs/common"
import {
  FeedbackDeliveryError,
  type FeedbackProvider,
} from "modules/contact/providers/feedback-provider"

export class FeedbackNotConfiguredError extends FeedbackDeliveryError {
  declare readonly stage: "config"

  constructor() {
    super("config")
    Object.defineProperty(this, "name", { value: "FeedbackNotConfiguredError" })
  }
}

/**
 * Stands in for the selected provider when its configuration is invalid. The
 * rest of the API keeps serving; every feedback submission fails with the
 * configuration error logged, rather than reaching a provider half-configured.
 */
export class UnconfiguredFeedbackProvider implements FeedbackProvider {
  readonly name = "unconfigured"
  private readonly logger = new Logger("FeedbackProvider")

  constructor(private readonly reason: string) {}

  send(): Promise<void> {
    this.logger.error(`Feedback not delivered. ${this.reason}`)
    return Promise.reject(new FeedbackNotConfiguredError())
  }
}
