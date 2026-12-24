import {
  FeedbackProviderConfigError,
  parseFeedbackProviderConfig,
} from "modules/contact/config/feedback-provider.config"

const BOARD_ID = "0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f"
const TOKEN = "secret-webhook-token"
const WEBHOOK_URL = `https://feedback.example.com/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`

const parse = (COTTO_FEEDBACK_WEBHOOK_URL = "") =>
  parseFeedbackProviderConfig({ COTTO_FEEDBACK_WEBHOOK_URL })

const parseError = (url?: string) => {
  try {
    parse(url)
  } catch (error) {
    return error as Error
  }
  throw new Error("expected the configuration to be rejected")
}

describe("parseFeedbackProviderConfig", () => {
  describe("valid webhook URL", () => {
    it("accepts the webhook URL", () => {
      expect(parse(WEBHOOK_URL)).toEqual({ webhookUrl: WEBHOOK_URL })
    })

    it("trims whitespace around the URL", () => {
      expect(parse(` ${WEBHOOK_URL}\n`)).toEqual({ webhookUrl: WEBHOOK_URL })
    })

    it("accepts a webhook served at the API origin's root, without /api", () => {
      const url = WEBHOOK_URL.replace("/api/", "/")

      expect(parse(url)).toEqual({ webhookUrl: url })
    })

    it.each([
      `http://localhost:4780/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
      `http://127.0.0.1:4780/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
      `http://worker-1.feedback.localhost:5000/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
    ])("accepts plain http for a local webhook: %s", (url) => {
      expect(parse(url)).toEqual({ webhookUrl: url })
    })
  })

  describe("missing or invalid webhook URL", () => {
    it.each(["", "   "])(
      "fails with an actionable error when the webhook URL is %j",
      (url) => {
        const error = parseError(url)

        expect(error).toBeInstanceOf(FeedbackProviderConfigError)
        expect(error.name).toBe("FeedbackProviderConfigError")
        expect(error.message).toBe(
          "Invalid feedback provider configuration: COTTO_FEEDBACK_WEBHOOK_URL is required. Copy the URL from Board settings → Incoming webhook into timecalendar-env-secret.",
        )
      },
    )

    it.each([
      [
        "a relative URL",
        `/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
        /not a valid absolute URL/,
      ],
      [
        "plain http to a remote host",
        WEBHOOK_URL.replace("https:", "http:"),
        /must use https/,
      ],
      [
        "a non-http scheme",
        WEBHOOK_URL.replace("https:", "ftp:"),
        /must use https/,
      ],
      [
        "the board page instead of the webhook",
        "https://feedback.example.com/boards/timecalendar",
        /incoming-webhook URL/,
      ],
      [
        "a board slug instead of its id",
        WEBHOOK_URL.replace(BOARD_ID, "timecalendar"),
        /incoming-webhook URL/,
      ],
      [
        "a missing token",
        WEBHOOK_URL.replace(TOKEN, ""),
        /incoming-webhook URL/,
      ],
    ])("rejects %s without echoing the URL", (_case, url, expected) => {
      const error = parseError(url)

      expect(error).toBeInstanceOf(FeedbackProviderConfigError)
      expect(error.message).toMatch(expected)
      expect(error.message).not.toContain(TOKEN)
      expect(error.message).not.toContain(new URL(WEBHOOK_URL).hostname)
    })
  })
})
