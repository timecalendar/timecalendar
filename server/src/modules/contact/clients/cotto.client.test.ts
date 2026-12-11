import { Logger } from "@nestjs/common"
import {
  buildCottoFeedbackBody,
  COTTO_REQUEST_TIMEOUT_MS,
  COTTO_TEXT_MAX_LENGTH,
  CottoClient,
  CottoDeliveryError,
} from "modules/contact/clients/cotto.client"
import type { FeedbackSubmission } from "modules/contact/providers/feedback-provider"

const TOKEN = "secret-webhook-token"
const WEBHOOK_URL = `https://cotto.example.com/api/hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/${TOKEN}`

const privateSubmission: FeedbackSubmission = {
  message: "private submitted message",
  email: "private.person@example.fr",
  name: "Private Person",
  data: {
    calendarIds: "calendar-1,calendar-2",
    schoolId: "school-1",
    schoolName: "Private School",
    calendarName: "Licence Informatique",
    deviceInfo:
      "iPhone 15 (iOS 18.1) · TimeCalendar 3.2.0 (412) · production · environment: production",
    calendarUrl: "webcal://example.fr/calendar.ics",
  },
}

const PRIVATE_PATTERN =
  /secret-webhook-token|cotto\.example\.com|private|example\.fr|Licence/

describe("buildCottoFeedbackBody", () => {
  it("maps the message, author and diagnostic context onto the webhook body", () => {
    expect(buildCottoFeedbackBody(privateSubmission)).toEqual({
      text: [
        "private submitted message",
        "",
        "---",
        "Device: iPhone 15 (iOS 18.1) · TimeCalendar 3.2.0 (412) · production · environment: production",
        "School: Private School",
        "School ID: school-1",
        "Programme: Licence Informatique",
        "Calendar URL: webcal://example.fr/calendar.ics",
        "Calendar IDs: calendar-1,calendar-2",
      ].join("\n"),
      author_email: "private.person@example.fr",
      author_name: "Private Person",
    })
  })

  it("sends the bare message when there is no context, and omits an empty author name", () => {
    expect(
      buildCottoFeedbackBody({
        message: "  Please add dark mode  ",
        email: "123@example.fr",
        name: "",
        data: { calendarIds: "", schoolName: "   " },
      }),
    ).toEqual({
      text: "Please add dark mode",
      author_email: "123@example.fr",
    })
  })

  it("keeps grade names and unknown context keys after the known ones", () => {
    const { text } = buildCottoFeedbackBody({
      message: "Message",
      email: "student@example.fr",
      name: "Student",
      data: { zeta: "last", gradeName: "M1", alpha: "first" },
    })

    expect(text).toBe("Message\n\n---\nGrade: M1\nalpha: first\nzeta: last")
  })

  it.each(["élève@example.fr", "student@example", "not-an-email", "a@b.c"])(
    "moves an address Cotto would reject (%s) into the text instead of failing the report",
    (email) => {
      const body = buildCottoFeedbackBody({
        message: "Message",
        email,
        name: "Student",
        data: { deviceInfo: "Pixel 9" },
      })

      expect(body).toEqual({
        text: `Message\n\n---\nEmail: ${email}\nDevice: Pixel 9`,
      })
    },
  )

  it("does not attribute an address over the RFC 5321 length limit", () => {
    const email = `${"a".repeat(250)}@example.fr`

    expect(
      buildCottoFeedbackBody({ message: "Message", email, name: "", data: {} }),
    ).not.toHaveProperty("author_email")
  })

  it("caps the author name at Cotto's 200 characters", () => {
    const body = buildCottoFeedbackBody({
      message: "Message",
      email: "student@example.fr",
      name: "N".repeat(300),
      data: {},
    })

    expect(body.author_name).toHaveLength(200)
    expect(body.author_name?.endsWith("…")).toBe(true)
  })

  it("truncates an oversized message so the text, context included, fits Cotto's 20,000 characters", () => {
    const { text } = buildCottoFeedbackBody({
      message: "m".repeat(30_000),
      email: "student@example.fr",
      name: "",
      data: { deviceInfo: "Pixel 9" },
    })

    expect(text).toHaveLength(COTTO_TEXT_MAX_LENGTH)
    expect(text.endsWith("…\n\n---\nDevice: Pixel 9")).toBe(true)
  })

  it("never splits a surrogate pair when truncating", () => {
    const { text } = buildCottoFeedbackBody({
      message: "😀".repeat(15_000),
      email: "student@example.fr",
      name: "",
      data: {},
    })

    expect(text.length).toBeLessThanOrEqual(COTTO_TEXT_MAX_LENGTH)
    expect(text).toBe(`${"😀".repeat(9_999)}…`)
  })

  it("caps each context value so one field cannot crowd out the message", () => {
    const { text } = buildCottoFeedbackBody({
      message: "Message",
      email: "student@example.fr",
      name: "",
      data: { calendarUrl: `https://example.fr/${"x".repeat(5_000)}` },
    })

    const lines = text.split("\n")
    const line = lines[lines.length - 1]
    expect(line.length).toBeLessThanOrEqual("Calendar URL: ".length + 1_000)
    expect(line.endsWith("…")).toBe(true)
  })

  it("strips control characters and lone surrogates that would inflate the JSON body", () => {
    const { text } = buildCottoFeedbackBody({
      message: "line one\u0000\u0007\nline\ttwo\u001b\ud800",
      email: "student@example.fr",
      name: "",
      data: {},
    })

    expect(text).toBe(`line one\nline\ttwo${String.fromCharCode(0xfffd)}`)
  })

  it("stays under Cotto's 64 kB body limit for a worst-case submission", () => {
    const body = buildCottoFeedbackBody({
      message: "\u0001ह".repeat(40_000),
      email: `${"a".repeat(240)}@example.fr`,
      name: "ह".repeat(500),
      data: Object.fromEntries(
        ["deviceInfo", "schoolName", "calendarUrl", "calendarIds"].map(
          (key) => [key, "ह".repeat(5_000)],
        ),
      ),
    })

    expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(64 * 1024)
  })

  it("never sends an empty text, which Cotto rejects", () => {
    expect(
      buildCottoFeedbackBody({
        message: "   ",
        email: "student@example.fr",
        name: "",
        data: {},
      }).text,
    ).toBe("(empty message)")
  })
})

describe("CottoClient", () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>
  let warn: jest.SpiedFunction<Logger["warn"]>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, "fetch")
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const client = (timeoutMs?: number) =>
    new CottoClient({ webhookUrl: WEBHOOK_URL }, timeoutMs)

  it("identifies itself as the cotto provider", () => {
    expect(client().name).toBe("cotto")
  })

  it("POSTs the mapped body as JSON to the board webhook URL with a timeout signal", async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "feedback-1" }), { status: 202 }),
    )

    await client().send(privateSubmission)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe(WEBHOOK_URL)
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init?.body as string)).toEqual(
      buildCottoFeedbackBody(privateSubmission),
    )
    expect(warn).not.toHaveBeenCalled()
  })

  it("defaults the request timeout to ten seconds", async () => {
    const timeout = jest.spyOn(AbortSignal, "timeout")
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 202 }))

    await client().send(privateSubmission)

    expect(COTTO_REQUEST_TIMEOUT_MS).toBe(10_000)
    expect(timeout).toHaveBeenCalledWith(10_000)
  })

  it.each([
    [400, "Cotto rejected the body"],
    [
      404,
      "the board ID or token in COTTO_FEEDBACK_WEBHOOK_URL is wrong, or the webhook URL was regenerated",
    ],
    [413, "the body is over Cotto's 64 kB limit"],
    [429, "rate limited by Cotto (60 calls a minute per webhook URL)"],
    [500, "Cotto is unavailable"],
    [503, "Cotto is unavailable"],
  ])(
    "propagates a %i as a response-stage delivery error with an actionable, private-free log",
    async (status, hint) => {
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            field: "author_email",
            message: "author_email: private.person@example.fr",
          }),
          { status },
        ),
      )

      const error = await client()
        .send(privateSubmission)
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(CottoDeliveryError)
      expect(error).toMatchObject({
        stage: "response",
        status,
        message: "Contact delivery failed",
        name: "CottoDeliveryError",
      })
      expect(JSON.stringify(error)).toBe(
        JSON.stringify({ stage: "response", status }),
      )
      expect(warn).toHaveBeenCalledWith(
        `Cotto feedback webhook answered ${status}: ${hint}`,
      )
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(PRIVATE_PATTERN)
    },
  )

  it("aborts a request Cotto does not answer within the timeout", async () => {
    fetchSpy.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason as Error),
          )
        }),
    )

    const error = await client(5)
      .send(privateSubmission)
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(CottoDeliveryError)
    expect(error).toMatchObject({ stage: "request", status: undefined })
    expect(warn).toHaveBeenCalledWith(
      "Cotto feedback webhook request failed: timed out",
    )
  })

  it("reports a network failure by its code only, never its message", async () => {
    fetchSpy.mockRejectedValueOnce(
      Object.assign(new TypeError(`fetch failed ${WEBHOOK_URL}`), {
        cause: { code: "ECONNREFUSED", message: `connect ${WEBHOOK_URL}` },
      }),
    )

    const error = await client()
      .send(privateSubmission)
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(CottoDeliveryError)
    expect(error).toMatchObject({ stage: "request" })
    expect(String(error)).not.toMatch(PRIVATE_PATTERN)
    expect(warn).toHaveBeenCalledWith(
      "Cotto feedback webhook request failed: network error (ECONNREFUSED)",
    )
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(PRIVATE_PATTERN)
  })

  it("treats a refused redirect as a request failure", async () => {
    fetchSpy.mockRejectedValueOnce(new TypeError("fetch failed"))

    await expect(client().send(privateSubmission)).rejects.toMatchObject({
      stage: "request",
    })
    expect(warn).toHaveBeenCalledWith(
      "Cotto feedback webhook request failed: network error",
    )
  })
})
