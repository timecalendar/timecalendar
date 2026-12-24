import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { Logger } from "@nestjs/common"
import {
  buildFeedbackWebhookBody,
  REQUEST_TIMEOUT_MS,
  TEXT_MAX_LENGTH,
  FeedbackWebhookClient,
  type FeedbackWebhookBody,
  WebhookDeliveryError,
} from "modules/contact/clients/feedback-webhook.client"
import type { FeedbackSubmission } from "modules/contact/providers/feedback-provider"

const TOKEN = "secret-webhook-token"
const WEBHOOK_URL = `https://feedback.example.com/api/hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/${TOKEN}`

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
    calendarSite: "example.fr",
  },
}

const PRIVATE_PATTERN =
  /secret-webhook-token|feedback\.example\.com|private|example\.fr|Licence/

describe("buildFeedbackWebhookBody", () => {
  const build = (submission: FeedbackSubmission) =>
    buildFeedbackWebhookBody(submission, "feedback-1")

  it("maps the message, author and diagnostic context onto the webhook body", () => {
    expect(build(privateSubmission)).toEqual({
      text: [
        "private submitted message",
        "",
        "---",
        "Device: iPhone 15 (iOS 18.1) · TimeCalendar 3.2.0 (412) · production · environment: production",
        "School: Private School",
        "School ID: school-1",
        "Programme: Licence Informatique",
        "Calendar site: example.fr",
        "Calendar IDs: calendar-1,calendar-2",
      ].join("\n"),
      external_id: "feedback-1",
      author_email: "private.person@example.fr",
      author_name: "Private Person",
    })
  })

  it("sends the bare message when there is no context, and omits an empty author name", () => {
    expect(
      build({
        message: "  Please add dark mode  ",
        email: "123@example.fr",
        name: "",
        data: { calendarIds: "", schoolName: "   " },
      }),
    ).toEqual({
      text: "Please add dark mode",
      external_id: "feedback-1",
      author_email: "123@example.fr",
    })
  })

  it("keeps grade names and unknown context keys after the known ones", () => {
    const { text } = build({
      message: "Message",
      email: "student@example.fr",
      name: "Student",
      data: { zeta: "last", gradeName: "M1", alpha: "first" },
    })

    expect(text).toBe("Message\n\n---\nGrade: M1\nalpha: first\nzeta: last")
  })

  it.each(["élève@example.fr", "student@example", "not-an-email", "a@b.c"])(
    "sends an address the feedback tool would reject (%s) as the author's name, never in the text",
    (email) => {
      const body = build({
        message: "Message",
        email,
        name: "Student",
        data: { deviceInfo: "Pixel 9" },
      })

      expect(body).toEqual({
        text: "Message\n\n---\nEmail: not a usable address, see the author's name\nDevice: Pixel 9",
        external_id: "feedback-1",
        author_name: email,
      })
    },
  )

  it("does not attribute an address over the RFC 5321 length limit", () => {
    const email = `${"a".repeat(250)}@example.fr`

    const body = build({ message: "Message", email, name: "", data: {} })
    expect(body).not.toHaveProperty("author_email")
    expect(body.author_name).toHaveLength(200)
    expect(body.text).not.toContain("example.fr")
  })

  it("caps the author name at the feedback tool's 200 characters", () => {
    const body = build({
      message: "Message",
      email: "student@example.fr",
      name: "N".repeat(300),
      data: {},
    })

    expect(body.author_name).toHaveLength(200)
    expect(body.author_name?.endsWith("…")).toBe(true)
  })

  it("truncates an oversized message so the text, context included, fits the feedback tool's 20,000 characters", () => {
    const { text } = build({
      message: "m".repeat(30_000),
      email: "student@example.fr",
      name: "",
      data: { deviceInfo: "Pixel 9" },
    })

    expect(text).toHaveLength(TEXT_MAX_LENGTH)
    expect(text.endsWith("…\n\n---\nDevice: Pixel 9")).toBe(true)
  })

  it("never splits a surrogate pair when truncating", () => {
    const { text } = build({
      message: "😀".repeat(15_000),
      email: "student@example.fr",
      name: "",
      data: {},
    })

    expect(text.length).toBeLessThanOrEqual(TEXT_MAX_LENGTH)
    expect(text).toBe(`${"😀".repeat(9_999)}…`)
  })

  it("caps each context value so one field cannot crowd out the message", () => {
    const { text } = build({
      message: "Message",
      email: "student@example.fr",
      name: "",
      data: { calendarSite: "x".repeat(5_000) },
    })

    const lines = text.split("\n")
    const line = lines[lines.length - 1]
    expect(line.length).toBeLessThanOrEqual("Calendar site: ".length + 1_000)
    expect(line.endsWith("…")).toBe(true)
  })

  it("strips control characters and lone surrogates that would inflate the JSON body", () => {
    const { text } = build({
      message: "line one\u0000\u0007\nline\ttwo\u001b\ud800",
      email: "student@example.fr",
      name: "",
      data: {},
    })

    expect(text).toBe(`line one\nline\ttwo${String.fromCharCode(0xfffd)}`)
  })

  it("stays under the feedback tool's 64 kB body limit for a worst-case submission", () => {
    const body = build({
      message: "\u0001ह".repeat(40_000),
      email: `${"a".repeat(240)}@example.fr`,
      name: "ह".repeat(500),
      data: Object.fromEntries(
        ["deviceInfo", "schoolName", "calendarSite", "calendarIds"].map(
          (key) => [key, "ह".repeat(5_000)],
        ),
      ),
    })

    expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(64 * 1024)
  })

  it("never sends an empty text, which the feedback tool rejects", () => {
    expect(
      build({
        message: "   ",
        email: "student@example.fr",
        name: "",
        data: {},
      }).text,
    ).toBe("(empty message)")
  })
})

describe("FeedbackWebhookClient", () => {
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
    new FeedbackWebhookClient({ webhookUrl: WEBHOOK_URL }, timeoutMs)

  it("identifies itself as the webhook provider", () => {
    expect(client().name).toBe("webhook")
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
    const body = JSON.parse(init?.body as string) as FeedbackWebhookBody
    expect(body.external_id).toMatch(
      /^timecalendar-feedback-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    expect(body).toEqual(
      buildFeedbackWebhookBody(privateSubmission, body.external_id),
    )
    expect(warn).not.toHaveBeenCalled()
  })

  it("gives identical submissions distinct external ids, so the feedback tool keeps both", async () => {
    fetchSpy.mockImplementation(async () => new Response(null, { status: 202 }))

    await client().send(privateSubmission)
    await client().send(privateSubmission)

    const [first, second] = fetchSpy.mock.calls.map(
      ([, init]) =>
        (JSON.parse(init?.body as string) as FeedbackWebhookBody).external_id,
    )
    expect(first).not.toBe(second)
  })

  it("defaults the request timeout to ten seconds", async () => {
    const timeout = jest.spyOn(AbortSignal, "timeout")
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 202 }))

    await client().send(privateSubmission)

    expect(REQUEST_TIMEOUT_MS).toBe(10_000)
    expect(timeout).toHaveBeenCalledWith(10_000)
  })

  it.each([
    [400, "the feedback tool rejected the body"],
    [
      404,
      "the board ID or token in COTTO_FEEDBACK_WEBHOOK_URL is wrong, or the webhook URL was regenerated",
    ],
    [413, "the body is over the feedback tool's 64 kB limit"],
    [
      429,
      "rate limited by the feedback tool (60 calls a minute per webhook URL)",
    ],
    [500, "the feedback tool is unavailable"],
    [503, "the feedback tool is unavailable"],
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

      expect(error).toBeInstanceOf(WebhookDeliveryError)
      expect(error).toMatchObject({
        stage: "response",
        status,
        message: "Contact delivery failed",
        name: "WebhookDeliveryError",
      })
      expect(JSON.stringify(error)).toBe(
        JSON.stringify({ stage: "response", status }),
      )
      expect(warn).toHaveBeenCalledWith(
        `Feedback webhook answered ${status}: ${hint}`,
      )
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(PRIVATE_PATTERN)
    },
  )

  it("aborts a request the feedback tool does not answer within the timeout", async () => {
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

    expect(error).toBeInstanceOf(WebhookDeliveryError)
    expect(error).toMatchObject({ stage: "request", status: undefined })
    expect(warn).toHaveBeenCalledWith(
      "Feedback webhook request failed: timed out",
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

    expect(error).toBeInstanceOf(WebhookDeliveryError)
    expect(error).toMatchObject({ stage: "request" })
    expect(String(error)).not.toMatch(PRIVATE_PATTERN)
    expect(warn).toHaveBeenCalledWith(
      "Feedback webhook request failed: network error (ECONNREFUSED)",
    )
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(PRIVATE_PATTERN)
  })

  it("refuses to follow a redirect, which would replay the POST as a GET", async () => {
    const requests: string[] = []
    const server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`)
      request.resume()
      response.writeHead(302, { Location: "/elsewhere" }).end()
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as AddressInfo

    try {
      const error = await new FeedbackWebhookClient({
        webhookUrl: `http://127.0.0.1:${port}/hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/${TOKEN}`,
      })
        .send(privateSubmission)
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(WebhookDeliveryError)
      expect(error).toMatchObject({ stage: "request" })
      expect(requests).toEqual([
        `POST /hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/${TOKEN}`,
      ])
      expect(warn).toHaveBeenCalledWith(
        "Feedback webhook request failed: network error",
      )
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
