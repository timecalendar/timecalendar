import {
  FeedbackProviderConfigError,
  parseFeedbackProviderConfig,
} from "modules/contact/config/feedback-provider.config"

const BOARD_ID = "0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f"
const TOKEN = "secret-webhook-token"
const WEBHOOK_URL = `https://cotto.example.com/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`

const parse = (FEEDBACK_PROVIDER: string, COTTO_FEEDBACK_WEBHOOK_URL = "") =>
  parseFeedbackProviderConfig({ FEEDBACK_PROVIDER, COTTO_FEEDBACK_WEBHOOK_URL })

const parseError = (provider: string, url?: string) => {
  try {
    parse(provider, url)
  } catch (error) {
    return error as Error
  }
  throw new Error("expected the configuration to be rejected")
}

describe("parseFeedbackProviderConfig", () => {
  describe("flag off", () => {
    it.each(["", "   ", "crisp", " CRISP "])(
      "keeps Crisp for %j without requiring any Cotto variable",
      (provider) => {
        expect(parse(provider)).toEqual({ provider: "crisp" })
      },
    )

    it("ignores a Cotto URL, even a malformed one, while Crisp is selected", () => {
      expect(parse("crisp", "not a url")).toEqual({ provider: "crisp" })
    })
  })

  describe("flag on", () => {
    it("selects Cotto with the webhook URL", () => {
      expect(parse("cotto", WEBHOOK_URL)).toEqual({
        provider: "cotto",
        cotto: { webhookUrl: WEBHOOK_URL },
      })
    })

    it("accepts the provider name case-insensitively and trims the URL", () => {
      expect(parse(" Cotto ", ` ${WEBHOOK_URL}\n`)).toEqual({
        provider: "cotto",
        cotto: { webhookUrl: WEBHOOK_URL },
      })
    })

    it("accepts a webhook served at the API origin's root, without /api", () => {
      const url = `https://api.cotto.example.com/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`

      expect(parse("cotto", url)).toEqual({
        provider: "cotto",
        cotto: { webhookUrl: url },
      })
    })

    it.each([
      `http://localhost:4780/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
      `http://127.0.0.1:4780/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
      `http://worker-1.cotto.localhost:5000/api/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
    ])("accepts plain http for a local Cotto: %s", (url) => {
      expect(parse("cotto", url)).toMatchObject({ provider: "cotto" })
    })
  })

  describe("flag on with missing or invalid Cotto secrets", () => {
    it.each(["", "   "])(
      "fails with an actionable error when the webhook URL is %j",
      (url) => {
        const error = parseError("cotto", url)

        expect(error).toBeInstanceOf(FeedbackProviderConfigError)
        expect(error.name).toBe("FeedbackProviderConfigError")
        expect(error.message).toBe(
          "Invalid feedback provider configuration: FEEDBACK_PROVIDER=cotto requires COTTO_FEEDBACK_WEBHOOK_URL. Copy the URL from the Cotto board's Board settings → Incoming webhook into timecalendar-env-secret, or set FEEDBACK_PROVIDER=crisp.",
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
        `ftp://cotto.example.com/hooks/boards/${BOARD_ID}/feedback/${TOKEN}`,
        /must use https/,
      ],
      [
        "the board page instead of the webhook",
        "https://cotto.example.com/boards/timecalendar",
        /must be a Cotto incoming-webhook URL/,
      ],
      [
        "a board slug instead of its id",
        `https://cotto.example.com/api/hooks/boards/timecalendar/feedback/${TOKEN}`,
        /must be a Cotto incoming-webhook URL/,
      ],
      [
        "a missing token",
        `https://cotto.example.com/api/hooks/boards/${BOARD_ID}/feedback/`,
        /must be a Cotto incoming-webhook URL/,
      ],
    ])("rejects %s without echoing the URL", (_case, url, expected) => {
      const error = parseError("cotto", url)

      expect(error).toBeInstanceOf(FeedbackProviderConfigError)
      expect(error.message).toMatch(expected)
      expect(error.message).not.toContain(TOKEN)
      expect(error.message).not.toContain("cotto.example.com")
    })
  })

  it("rejects an unknown provider, listing the accepted values", () => {
    const error = parseError("zendesk")

    expect(error).toBeInstanceOf(FeedbackProviderConfigError)
    expect(error.message).toBe(
      'Invalid feedback provider configuration: FEEDBACK_PROVIDER must be one of "crisp", "cotto" (got "zendesk").',
    )
  })
})
