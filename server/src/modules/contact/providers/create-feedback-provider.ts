import { Logger } from "@nestjs/common"
import { COTTO_FEEDBACK_WEBHOOK_URL } from "config/constants"
import { FeedbackWebhookClient } from "modules/contact/clients/feedback-webhook.client"
import {
  type FeedbackWebhookConfig,
  FeedbackProviderConfigError,
  parseFeedbackProviderConfig,
} from "modules/contact/config/feedback-provider.config"
import type { FeedbackProvider } from "modules/contact/providers/feedback-provider"
import { UnconfiguredFeedbackProvider } from "modules/contact/providers/unconfigured-feedback-provider"

export type FeedbackProviderName = FeedbackWebhookClient["name"]

const logger = new Logger("FeedbackProvider")

export const createFeedbackProvider = (
  config: FeedbackWebhookConfig,
): FeedbackProvider => {
  logger.log("Feedback submissions are delivered to the feedback webhook")
  return new FeedbackWebhookClient(config)
}

/**
 * Resolves the provider once, while the module initializes. An invalid
 * configuration is logged at boot and disables feedback alone: the server is a
 * single replica whose restarts re-read the shared ConfigMap, so failing boot
 * over a feedback setting could take the whole API down.
 */
export const createConfiguredFeedbackProvider = (): FeedbackProvider => {
  let config: FeedbackWebhookConfig
  try {
    config = parseFeedbackProviderConfig({
      COTTO_FEEDBACK_WEBHOOK_URL,
    })
  } catch (error) {
    if (!(error instanceof FeedbackProviderConfigError)) throw error
    logger.error(
      `${error.message} Every feedback submission fails with 503 until this is fixed.`,
    )
    return new UnconfiguredFeedbackProvider(error.message)
  }
  return createFeedbackProvider(config)
}
