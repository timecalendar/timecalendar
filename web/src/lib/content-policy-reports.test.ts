import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { countReport, logReportSummary } from "./content-policy-reports"

const TOKEN = "secret-calendar-token"

/** What Chromium posts for a blocked inline script. */
const browserReport = {
  "csp-report": {
    "document-uri": `https://timecalendar.app/app?token=${TOKEN}`,
    referrer: `https://timecalendar.app/c/${TOKEN}`,
    "violated-directive": "script-src-elem",
    "effective-directive": "script-src-elem",
    "original-policy": "default-src 'none'; script-src 'self'",
    disposition: "enforce",
    "blocked-uri": `https://scripts.example.com/${TOKEN}.js`,
    "line-number": 1,
    "script-sample": `steal('${TOKEN}')`,
    "status-code": 200,
  },
}

const send = (body: BodyInit) =>
  countReport(
    new Request("https://timecalendar.app/csp-report", {
      method: "POST",
      headers: { "User-Agent": "Mozilla/5.0", "X-Forwarded-For": "192.0.2.1" },
      body,
    }),
  )

const sendDirective = (name: unknown) =>
  send(JSON.stringify({ "csp-report": { "effective-directive": name } }))

describe("content policy reports", () => {
  const log = vi.spyOn(console, "info")

  beforeEach(() => {
    vi.useFakeTimers()
    log.mockReset().mockReturnValue(undefined)
  })
  afterEach(() => {
    logReportSummary()
    vi.useRealTimers()
  })

  test("keeps a count, and nothing else of the report", async () => {
    expect((await send(JSON.stringify(browserReport))).status).toBe(204)
    expect(log).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(log.mock.calls).toEqual([
      [
        '{"message":"content policy violations","counts":{"script-src-elem":1}}',
      ],
    ])
  })

  test("writes one line for a flood, then starts again from zero", async () => {
    for (let index = 0; index < 500; index++) {
      await sendDirective("img-src")
      await sendDirective(`made-up-${index}`)
    }
    vi.runAllTimers()
    await sendDirective("img-src")
    vi.runAllTimers()
    expect(log.mock.calls).toEqual([
      [
        '{"message":"content policy violations","counts":{"img-src":500,"other":500}}',
      ],
      ['{"message":"content policy violations","counts":{"img-src":1}}'],
    ])
  })

  test.each([
    ["an unknown name", TOKEN],
    ["a name of JavaScript itself", "__proto__"],
    ["no name", undefined],
    ["an object", { token: TOKEN }],
  ])("counts %s as other", async (_case, name) => {
    await sendDirective(name)
    vi.runAllTimers()
    expect(log.mock.calls).toEqual([
      ['{"message":"content policy violations","counts":{"other":1}}'],
    ])
  })

  test.each([
    ["no body", ""],
    ["text", TOKEN],
    ["other JSON", "[1]"],
    ["null", "null"],
  ])("ignores %s", async (_case, body) => {
    expect((await send(body)).status).toBe(204)
    vi.runAllTimers()
    expect(log).not.toHaveBeenCalled()
  })

  test("stops reading a body that is too long", async () => {
    let chunks = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks++
        controller.enqueue(new Uint8Array(4096).fill(32))
      },
    })
    const request = new Request("https://timecalendar.app/csp-report", {
      method: "POST",
      body: endless,
      duplex: "half",
    } as RequestInit)
    expect((await countReport(request)).status).toBe(204)
    expect(chunks).toBeLessThan(10)
    vi.runAllTimers()
    expect(log).not.toHaveBeenCalled()
  })
})
