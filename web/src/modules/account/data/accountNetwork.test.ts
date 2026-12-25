import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createNetwork } from "./accountNetwork"
import { readAccountFn, syncFn } from "./accountServerFns"

vi.mock("./accountServerFns", () => ({
  matchCalendarsFn: vi.fn(),
  readAccountFn: vi.fn(),
  signOutOthersFn: vi.fn(),
  startAccountFn: vi.fn(),
  syncFn: vi.fn(),
}))

const answers = (value: unknown) =>
  vi.mocked(syncFn).mockResolvedValue(value as never)
const request = {} as Parameters<ReturnType<typeof createNetwork>["sync"]>[0]

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(syncFn).mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("createNetwork", () => {
  it("names the person of the page in every request", async () => {
    answers({ status: "ok", answer: 1 })
    await createNetwork("a").sync(request)
    expect(vi.mocked(syncFn).mock.calls[0]![0]).toMatchObject({
      data: { person: "a", request },
    })
  })

  it("never throws, and says when there is no network", async () => {
    vi.mocked(syncFn).mockRejectedValue(new TypeError("Failed to fetch"))
    const { sync } = createNetwork("a")
    expect(await sync(request)).toEqual({ status: "none", isOffline: false })
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
    expect(await sync(request)).toEqual({ status: "none", isOffline: true })
  })

  it("does not believe the page of a hotel", async () => {
    answers("<html>")
    expect(await createNetwork("a").sync(request)).toMatchObject({
      status: "none",
    })
  })

  it("asks nothing before the time that our server gave", async () => {
    answers({ status: "error", code: "TOO_MANY_REQUESTS", retryAfter: 60 })
    const { sync, readAccount } = createNetwork("a")
    await sync(request)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await sync(request)).toEqual({
      status: "error",
      code: "TOO_MANY_REQUESTS",
      retryAfter: 40,
    })
    expect(syncFn).toHaveBeenCalledTimes(1)
    // The limit is the one of a route.
    vi.mocked(readAccountFn).mockResolvedValue({ status: "ok" } as never)
    expect(await readAccount()).toEqual({ status: "ok" })
    await vi.advanceTimersByTimeAsync(40_000)
    await sync(request)
    expect(syncFn).toHaveBeenCalledTimes(2)
  })
})
