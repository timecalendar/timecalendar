import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"

const URL = "*/v1/client-configuration"
const off = { enabled: false, offered: false, minimumVersion: null }
const answerWith = (body: object, status = 200) =>
  server.use(http.get(URL, () => HttpResponse.json(body, { status })))
const switches = (repeat: object) => ({
  sync: off,
  signIn: off,
  newAccounts: off,
  repeat,
})
const OPEN = switches({ offered: true, minimumVersion: null })
const CLOSED = switches({ offered: false, minimumVersion: null })

describe("what our API lets the website offer", () => {
  let read: (typeof import("./clientConfiguration.server"))["readWebOffer"]
  // A server that has just started: it knows nothing yet.
  beforeEach(async () => {
    vi.resetModules()
    read = (await import("./clientConfiguration.server")).readWebOffer
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const repeat = async () => (await read()).repeat

  it("offers to repeat an event when the switch is open", async () => {
    answerWith(OPEN)
    expect(await repeat()).toBe(true)
  })

  it.each<[name: string, answer: () => void]>([
    ["the switch is closed", () => answerWith(CLOSED)],
    ["our API fails", () => answerWith({}, 500)],
    [
      "it cannot be reached",
      () => server.use(http.get(URL, () => HttpResponse.error())),
    ],
    ["its answer is no configuration", () => answerWith([])],
    [
      "it does not know this switch yet",
      () => answerWith({ ...OPEN, repeat: undefined }),
    ],
  ])("offers nothing when %s", async (_, answer) => {
    answer()
    expect(await repeat()).toBe(false)
  })

  it("keeps the last answer while there is no new one, and refreshes after TTL", async () => {
    vi.useFakeTimers()
    answerWith(OPEN)
    expect(await repeat()).toBe(true)

    // Within TTL, cached value is served without re-fetching.
    answerWith(CLOSED)
    expect(await repeat()).toBe(true)

    // After TTL, a backend failure keeps the previous configuration.
    vi.advanceTimersByTime(60_001)
    answerWith({}, 500)
    expect(await repeat()).toBe(true)

    // Failures are not cached, so the next call recovers immediately.
    answerWith(CLOSED)
    expect(await repeat()).toBe(false)
  })

  it("deduplicates concurrent in-flight requests and caches valid answers", async () => {
    let hits = 0
    server.use(
      http.get(URL, async () => {
        hits += 1
        await new Promise((resolve) => setTimeout(resolve, 15))
        return HttpResponse.json(OPEN)
      }),
    )

    const [first, second, third] = await Promise.all([read(), read(), read()])
    expect(first.repeat).toBe(true)
    expect(second.repeat).toBe(true)
    expect(third.repeat).toBe(true)
    expect(hits).toBe(1)

    expect((await read()).repeat).toBe(true)
    expect(hits).toBe(1)
  })

  it.each([
    ["2s caller first, 10s caller second", "shortFirst"],
    ["10s caller first, 2s caller second", "longFirst"],
  ] as const)(
    "applies shorter deadlines independently without poisoning the shared 10s fetch (%s)",
    async (_label, order) => {
      vi.useFakeTimers()
      let hits = 0
      let releaseResponse!: () => void
      const responseGate = new Promise<void>((resolve) => {
        releaseResponse = resolve
      })
      const bothOpen = {
        sync: off,
        signIn: { offered: true, minimumVersion: null },
        newAccounts: off,
        repeat: { offered: true, minimumVersion: null },
      }
      server.use(
        http.get(URL, async () => {
          hits += 1
          await responseGate
          return HttpResponse.json(bothOpen)
        }),
      )

      const shortPromise =
        order === "shortFirst" ? read({ timeout: 2_000 }) : undefined
      const longPromise = read()
      const finalShortPromise = shortPromise ?? read({ timeout: 2_000 })

      let longResolved = false
      void longPromise.then(() => {
        longResolved = true
      })

      // At 2s, only the 2s caller times out; the shared 10s fetch stays alive.
      await vi.advanceTimersByTimeAsync(2_000)
      await expect(finalShortPromise).resolves.toMatchObject({
        repeat: false,
        signIn: false,
      })
      expect(longResolved).toBe(false)

      // Backend responds at 3s: the 10s caller gets the real config and warms the cache.
      await vi.advanceTimersByTimeAsync(1_000)
      releaseResponse()
      await expect(longPromise).resolves.toMatchObject({
        repeat: true,
        signIn: true,
      })
      expect(hits).toBe(1)
      await expect(read({ timeout: 2_000 })).resolves.toMatchObject({
        repeat: true,
        signIn: true,
      })
      expect(hits).toBe(1)
    },
  )
})
