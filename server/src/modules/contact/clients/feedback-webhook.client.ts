import { randomUUID } from "node:crypto"
import { Logger } from "@nestjs/common"
import type { FeedbackWebhookConfig } from "modules/contact/config/feedback-provider.config"
import {
  FeedbackDeliveryError,
  type FeedbackProvider,
  type FeedbackSubmission,
} from "modules/contact/providers/feedback-provider"

/**
 * The body of the incoming webhook of a feedback board
 * (`POST /hooks/boards/:boardId/feedback/:token`). The feedback tool ignores any other
 * field and stores no free-form metadata, so the diagnostic context travels in
 * `text`.
 */
export type FeedbackWebhookBody = {
  text: string
  external_id: string
  author_email?: string
  author_name?: string
}

export type WebhookDeliveryStage = "request" | "response"

export class WebhookDeliveryError extends FeedbackDeliveryError {
  declare readonly stage: WebhookDeliveryStage

  constructor(
    stage: WebhookDeliveryStage,
    readonly status?: number,
  ) {
    super(stage)
    Object.defineProperty(this, "name", { value: "WebhookDeliveryError" })
  }
}

export const REQUEST_TIMEOUT_MS = 10_000

// The feedback tool's limits: `text` 1–20,000 UTF-16 units after trimming, `author_name`
// up to 200, a body up to 64 kB. A UTF-16 unit encodes to at most 3 UTF-8
// bytes once control characters and lone surrogates are gone, so a full-length
// text plus a capped e-mail and name stays under the body limit.
export const TEXT_MAX_LENGTH = 20_000
const AUTHOR_NAME_MAX_LENGTH = 200
const AUTHOR_EMAIL_MAX_LENGTH = 254
const CONTEXT_VALUE_MAX_LENGTH = 1_000
const TRUNCATION_MARK = "…"
const CONTEXT_SEPARATOR = "\n\n---\n"

// The feedback tool validates author_email with zod 4's e-mail pattern and rejects the
// whole submission on a mismatch. An address it would reject travels as the
// author's name instead, so the report still arrives with its reply-to. The text
// holds no address: it is read by more than the person who answers.
const ACCEPTED_EMAIL_PATTERN =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

const CONTEXT_LABELS: Record<string, string> = {
  deviceInfo: "Device",
  schoolName: "School",
  schoolId: "School ID",
  calendarName: "Programme",
  gradeName: "Grade",
  calendarSite: "Calendar site",
  linkReference: "Link reference",
  calendarIds: "Calendar IDs",
}

const KEEP_CONTROL_CHARACTERS = new Set(["\t", "\n", "\r"])
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd)

const sanitize = (value: string) =>
  Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0
    if (code >= 0xd800 && code <= 0xdfff) return REPLACEMENT_CHARACTER
    if (
      (code < 0x20 || code === 0x7f) &&
      !KEEP_CONTROL_CHARACTERS.has(character)
    )
      return ""
    return character
  }).join("")

const truncate = (value: string, maxLength: number) => {
  if (value.length <= maxLength) return value
  if (maxLength <= TRUNCATION_MARK.length)
    return TRUNCATION_MARK.slice(0, maxLength)
  let kept = value.slice(0, maxLength - TRUNCATION_MARK.length)
  const lastCode = kept.charCodeAt(kept.length - 1)
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) kept = kept.slice(0, -1)
  return `${kept}${TRUNCATION_MARK}`
}

const contextLines = (data: Record<string, string>, emailRefused: boolean) => {
  const known = Object.keys(CONTEXT_LABELS).filter((key) => key in data)
  const unknown = Object.keys(data)
    .filter((key) => !(key in CONTEXT_LABELS))
    .sort()
  const lines = [...known, ...unknown].flatMap((key) => {
    const value = truncate(sanitize(data[key]).trim(), CONTEXT_VALUE_MAX_LENGTH)
    return value ? [`${CONTEXT_LABELS[key] ?? key}: ${value}`] : []
  })
  return emailRefused
    ? ["Email: not a usable address, see the author's name", ...lines]
    : lines
}

// Without an external_id the feedback tool treats an identical body as a repeat and keeps
// the first, so a user re-reporting the same words later would be dropped. One
// id per submission keeps Crisp's one-conversation-per-submission behaviour.
export const buildFeedbackWebhookBody = (
  { message, email, name, data }: FeedbackSubmission,
  externalId: string,
): FeedbackWebhookBody => {
  const normalizedEmail = email.trim()
  const attributable =
    normalizedEmail.length <= AUTHOR_EMAIL_MAX_LENGTH &&
    ACCEPTED_EMAIL_PATTERN.test(normalizedEmail)
  const emailRefused = !attributable && normalizedEmail !== ""
  const authorName = truncate(
    sanitize(emailRefused ? normalizedEmail : name).trim(),
    AUTHOR_NAME_MAX_LENGTH,
  ).trim()

  const lines = contextLines(data, emailRefused)
  const context = lines.length ? `${CONTEXT_SEPARATOR}${lines.join("\n")}` : ""
  const body =
    truncate(sanitize(message).trim(), TEXT_MAX_LENGTH - context.length) ||
    "(empty message)"

  return {
    text: `${body}${context}`,
    external_id: externalId,
    ...(attributable ? { author_email: normalizedEmail } : {}),
    ...(authorName && normalizedEmail ? { author_name: authorName } : {}),
  }
}

const STATUS_HINTS: Record<number, string> = {
  400: "the feedback tool rejected the body",
  404: "the board ID or token in COTTO_FEEDBACK_WEBHOOK_URL is wrong, or the webhook URL was regenerated",
  413: "the body is over the feedback tool's 64 kB limit",
  429: "rate limited by the feedback tool (60 calls a minute per webhook URL)",
}

// Only the error's name and the socket error code are reported: a fetch
// failure's message or cause can carry the request URL, and with it the token.
const describeRequestFailure = (error: unknown) => {
  const failure = error as
    | { name?: unknown; cause?: { code?: unknown } }
    | null
    | undefined
  if (failure?.name === "TimeoutError") return "timed out"
  const code = failure?.cause?.code
  return typeof code === "string" ? `network error (${code})` : "network error"
}

export class FeedbackWebhookClient implements FeedbackProvider {
  readonly name = "webhook"
  private readonly logger = new Logger(FeedbackWebhookClient.name)

  constructor(
    private readonly config: FeedbackWebhookConfig,
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {}

  async send(submission: FeedbackSubmission) {
    let response: Response
    try {
      response = await fetch(this.config.webhookUrl, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          buildFeedbackWebhookBody(
            submission,
            `timecalendar-feedback-${randomUUID()}`,
          ),
        ),
        // A redirected POST would be replayed as a GET and drop the report.
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      this.logger.warn(
        `Feedback webhook request failed: ${describeRequestFailure(error)}`,
      )
      throw new WebhookDeliveryError("request")
    }

    // The body is never read: a success carries only its feedback id, and
    // an error body can echo submitted fields.
    await response.body?.cancel().catch(() => undefined)

    if (!response.ok) {
      const hint =
        STATUS_HINTS[response.status] ?? "the feedback tool is unavailable"
      this.logger.warn(`Feedback webhook answered ${response.status}: ${hint}`)
      throw new WebhookDeliveryError("response", response.status)
    }
  }
}
