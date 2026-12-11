import type { FeedbackProviderName } from "modules/contact/config/feedback-provider.config"

export type FeedbackSubmission = {
  message: string
  email: string
  name: string
  data: Record<string, string>
}

export type FeedbackProviderLabel = FeedbackProviderName | "unconfigured"

export interface FeedbackProvider {
  readonly name: FeedbackProviderLabel
  send(submission: FeedbackSubmission): Promise<void>
}

export const FEEDBACK_PROVIDER_TOKEN = Symbol("FeedbackProvider")

export type FeedbackDeliveryStage =
  | "create"
  | "metadata"
  | "message"
  | "request"
  | "response"
  | "config"

/**
 * A provider-side delivery failure. It carries only a closed-union stage, never
 * the vendor's error, so nothing submitted or returned can reach a response,
 * log line or metric label through it.
 */
export abstract class FeedbackDeliveryError extends Error {
  constructor(readonly stage: FeedbackDeliveryStage) {
    super("Contact delivery failed")
  }
}
