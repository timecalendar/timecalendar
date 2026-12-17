export type CottoFeedbackConfig = {
  webhookUrl: string
}

export type FeedbackProviderEnv = {
  COTTO_FEEDBACK_WEBHOOK_URL: string
}

export class FeedbackProviderConfigError extends Error {
  constructor(detail: string) {
    super(`Invalid feedback provider configuration: ${detail}`)
    Object.defineProperty(this, "name", {
      value: "FeedbackProviderConfigError",
    })
  }
}

// Cotto serves the webhook at `/hooks/boards/:boardId/feedback/:token`, behind
// an `/api` prefix when the API shares the app's origin. Matching the tail
// accepts both shapes of the URL its board settings page hands out.
const COTTO_WEBHOOK_PATH =
  /\/hooks\/boards\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/feedback\/[^/]+$/i

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

const isLoopbackHost = (hostname: string) =>
  LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".localhost")

const MISSING_WEBHOOK_URL =
  "COTTO_FEEDBACK_WEBHOOK_URL is required. Copy the URL from Board settings → Incoming webhook into timecalendar-env-secret."

// Every message below withholds the URL itself: its path carries the webhook
// token, and a boot failure lands in pod logs.
const parseCottoWebhookUrl = (value: string): CottoFeedbackConfig => {
  const trimmed = value.trim()
  if (!trimmed) throw new FeedbackProviderConfigError(MISSING_WEBHOOK_URL)

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new FeedbackProviderConfigError(
      "COTTO_FEEDBACK_WEBHOOK_URL is not a valid absolute URL (value withheld: it contains the webhook token).",
    )
  }

  const secureEnough =
    url.protocol === "https:" ||
    (url.protocol === "http:" && isLoopbackHost(url.hostname))
  if (!secureEnough) {
    throw new FeedbackProviderConfigError(
      "COTTO_FEEDBACK_WEBHOOK_URL must use https (http is accepted for localhost only): the webhook token travels in the URL.",
    )
  }

  if (!COTTO_WEBHOOK_PATH.test(url.pathname)) {
    throw new FeedbackProviderConfigError(
      "COTTO_FEEDBACK_WEBHOOK_URL must be a Cotto incoming-webhook URL ending in /hooks/boards/<board-id>/feedback/<token>.",
    )
  }

  return { webhookUrl: url.toString() }
}

export const parseFeedbackProviderConfig = (
  env: FeedbackProviderEnv,
): CottoFeedbackConfig => parseCottoWebhookUrl(env.COTTO_FEEDBACK_WEBHOOK_URL)
