import { Logger } from "@nestjs/common"
import { COTTO_FEEDBACK_WEBHOOK_URL, FEEDBACK_PROVIDER } from "config/constants"
import { CottoClient } from "modules/contact/clients/cotto.client"
import { CrispClient } from "modules/contact/clients/crisp.client"
import {
  type FeedbackProviderConfig,
  FeedbackProviderConfigError,
  parseFeedbackProviderConfig,
} from "modules/contact/config/feedback-provider.config"
import type { FeedbackProvider } from "modules/contact/providers/feedback-provider"
import { UnconfiguredFeedbackProvider } from "modules/contact/providers/unconfigured-feedback-provider"

const logger = new Logger("FeedbackProvider")

export const createFeedbackProvider = (
  config: FeedbackProviderConfig,
): FeedbackProvider => {
  if (config.provider === "crisp") return new CrispClient()

  logger.log("Feedback submissions are delivered to Cotto")
  return new CottoClient(config.cotto)
}

/**
 * Resolves the provider once, while the module initializes. An invalid
 * configuration is logged at boot and disables feedback alone: the server is a
 * single replica whose restarts re-read the shared ConfigMap, so failing boot
 * over a feedback setting could take the whole API down.
 */
export const createConfiguredFeedbackProvider = (): FeedbackProvider => {
  let config: FeedbackProviderConfig
  try {
    config = parseFeedbackProviderConfig({
      FEEDBACK_PROVIDER,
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
