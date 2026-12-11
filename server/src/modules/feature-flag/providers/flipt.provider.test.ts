import { Logger } from "@nestjs/common"
import { OpenFeature, StandardResolutionReasons } from "@openfeature/server-sdk"
import {
  FLIPT_CACHE_TTL_MS,
  FLIPT_TIMEOUT_MS,
  createFliptProvider,
} from "modules/feature-flag/providers/flipt.provider"

const settings = {
  url: "http://flipt.test:8080",
  environment: "timecalendar-test",
  token: "secret-token",
}

const KNOWN_FLAGS: ReadonlySet<string> = new Set([
  "cotto-feedback",
  "export-guides-v1",
  "onboarding-copy",
  "unknown",
])

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

/** An OFREP success body, as Flipt answers it. */
const evaluated = (
  key: string,
  value: boolean | string,
  reason = "TARGETING_MATCH",
) => json(200, { key, value, reason, variant: String(value), metadata: {} })

describe("createFliptProvider", () => {
  let fetchMock: jest.Mock<Promise<Response>, [Request, RequestInit?]>

  const useFlipt = async () => {
    await OpenFeature.setProviderAndWait(
      createFliptProvider(settings, KNOWN_FLAGS, fetchMock),
    )
    return OpenFeature.getClient()
  }

  beforeEach(() => {
    fetchMock = jest.fn()
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    await OpenFeature.clearProviders()
  })

  it("evaluates through the OFREP endpoint with the token, the environment and the context", async () => {
    fetchMock.mockResolvedValue(evaluated("cotto-feedback", true))
    const client = await useFlipt()

    const value = await client.getBooleanValue("cotto-feedback", false, {
      targetingKey: "calendar-1",
      school: "esiee",
    })

    expect(value).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [request] = fetchMock.mock.calls[0]
    expect(request.method).toBe("POST")
    expect(request.url).toBe(
      "http://flipt.test:8080/ofrep/v1/evaluate/flags/cotto-feedback",
    )
    expect(request.headers.get("authorization")).toBe("Bearer secret-token")
    expect(request.headers.get("x-flipt-environment")).toBe("timecalendar-test")
    expect(await request.json()).toEqual({
      context: { targetingKey: "calendar-1", school: "esiee" },
    })
  })

  it("returns false for a disabled flag", async () => {
    fetchMock.mockResolvedValue(evaluated("cotto-feedback", false, "DISABLED"))
    const client = await useFlipt()

    const details = await client.getBooleanDetails("cotto-feedback", true)

    expect(details.value).toBe(false)
    expect(details.reason).toBe("DISABLED")
  })

  it("returns the matched variant of a variant flag", async () => {
    fetchMock.mockResolvedValue(evaluated("onboarding-copy", "short"))
    const client = await useFlipt()

    expect(await client.getStringValue("onboarding-copy", "long")).toBe("short")
  })

  it("falls back to the default for a flag missing from the environment", async () => {
    fetchMock.mockResolvedValue(
      json(404, {
        key: "unknown",
        errorCode: "FLAG_NOT_FOUND",
        errorDetails: "flag not found",
      }),
    )
    const client = await useFlipt()

    const details = await client.getBooleanDetails("unknown", true)

    expect(details.value).toBe(true)
    expect(details.errorCode).toBe("FLAG_NOT_FOUND")
  })

  it("falls back to the default when Flipt is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"))
    const client = await useFlipt()

    const details = await client.getBooleanDetails("cotto-feedback", true)

    expect(details.value).toBe(true)
    expect(details.errorCode).toBe("GENERAL")
  })

  it("falls back to the default when Flipt rejects the token", async () => {
    fetchMock.mockResolvedValue(json(401, { message: "unauthenticated" }))
    const client = await useFlipt()

    expect(await client.getBooleanValue("cotto-feedback", false)).toBe(false)
  })

  it("serves the last known value through a Flipt outage", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-11T08:00:00Z") })
    fetchMock
      .mockResolvedValueOnce(evaluated("export-guides-v1", true))
      .mockResolvedValueOnce(json(503, { message: "unavailable" }))
      .mockResolvedValueOnce(
        // An OFREP-shaped 500, which OFREP itself would return as an answer.
        json(500, { key: "export-guides-v1", errorCode: "PARSE_ERROR" }),
      )
    const client = await useFlipt()

    expect(await client.getBooleanValue("export-guides-v1", false)).toBe(true)
    jest.setSystemTime(Date.now() + FLIPT_CACHE_TTL_MS)
    const details = await client.getBooleanDetails("export-guides-v1", false)

    expect(details.value).toBe(true)
    expect(details.reason).toBe(StandardResolutionReasons.STALE)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    jest.setSystemTime(Date.now() + FLIPT_CACHE_TTL_MS)
    const afterServerError = await client.getBooleanDetails(
      "export-guides-v1",
      false,
    )
    expect(afterServerError.value).toBe(true)
    expect(afterServerError.reason).toBe(StandardResolutionReasons.STALE)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("hands a 429 to OFREP from its headers, without waiting on its body", async () => {
    jest.useFakeTimers()
    fetchMock.mockImplementation(
      async () =>
        new Response(new ReadableStream<Uint8Array>(), {
          status: 429,
          headers: { "Retry-After": "120" },
        }),
    )
    const client = await useFlipt()

    // Settles with no timer advanced: the stalled body is never read.
    const details = await client.getBooleanDetails("cotto-feedback", false)

    expect(details.value).toBe(false)
    // Retry-After was read: OFREP pauses until two minutes from now.
    expect(details.errorMessage).toBe(
      `rate limit exceeded, try again after ${new Date(Date.now() + 120_000).toString()}`,
    )
  })

  it("backs off after a 429 and serves the default meanwhile", async () => {
    fetchMock.mockImplementation(async () =>
      json(429, { message: "slow down" }),
    )
    const client = await useFlipt()

    expect(await client.getBooleanValue("cotto-feedback", false)).toBe(false)
    expect(await client.getBooleanValue("cotto-feedback", false)).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("never sends a key outside the registered flags to Flipt", async () => {
    const client = await useFlipt()

    const details = await client.getBooleanDetails("attacker-chosen", false)

    expect(details.value).toBe(false)
    expect(details.errorCode).toBe("FLAG_NOT_FOUND")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it(`gives up after ${FLIPT_TIMEOUT_MS} ms instead of holding the request`, async () => {
    jest.useFakeTimers()
    fetchMock.mockImplementation(
      (_request, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    )
    const client = await useFlipt()

    const pending = client.getBooleanDetails("export-guides-v1", true)
    await jest.advanceTimersByTimeAsync(FLIPT_TIMEOUT_MS - 1)
    let settled = false
    void pending.then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)

    await jest.advanceTimersByTimeAsync(1)
    const details = await pending

    expect(details.value).toBe(true)
    expect(details.errorCode).toBe("GENERAL")
  })

  it(`gives up when the body stalls past ${FLIPT_TIMEOUT_MS} ms after the headers`, async () => {
    jest.useFakeTimers()
    fetchMock.mockImplementation(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start: (controller) =>
              controller.enqueue(new TextEncoder().encode('{"key":')),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    )
    const client = await useFlipt()

    const pending = client.getBooleanDetails("export-guides-v1", true)
    await jest.advanceTimersByTimeAsync(FLIPT_TIMEOUT_MS)
    const details = await pending

    expect(details.value).toBe(true)
    expect(details.errorCode).toBe("GENERAL")
  })
})
