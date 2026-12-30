import { Logger } from "@nestjs/common"
import { subDays } from "date-fns"
import type { RefreshEvidence } from "modules/calendar/helpers/refresh-problem"
import { CalendarRefreshProblemStateEnum } from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import type { CalendarRefreshRepository } from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"

const NOW = new Date("2026-11-10T12:00:00.000Z")

const linkDeadEvidence = (now = NOW): RefreshEvidence => ({
  failingSince: subDays(now, 6),
  failedDays: 4,
  lastFailure: "http_client",
  workedAt: subDays(now, 7),
  workingLinks: 5,
  hostWorkedAt: subDays(now, 1),
})

const schoolSilentEvidence = (now = NOW): RefreshEvidence => ({
  failingSince: subDays(now, 6),
  failedDays: 4,
  lastFailure: "http_client",
  workedAt: subDays(now, 7),
  workingLinks: 0,
  hostWorkedAt: subDays(now, 7),
})

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe("CalendarRefreshService (problem cache)", () => {
  let repository: jest.Mocked<
    Pick<
      CalendarRefreshRepository,
      "findEvidence" | "recordSuccess" | "recordFailure"
    >
  >
  let service: CalendarRefreshService

  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ["nextTick", "queueMicrotask", "setImmediate"],
    })
    jest.setSystemTime(NOW)

    repository = {
      findEvidence: jest.fn(),
      recordSuccess: jest.fn().mockResolvedValue(undefined),
      recordFailure: jest.fn().mockResolvedValue(undefined),
    }
    service = new CalendarRefreshService(
      repository as unknown as CalendarRefreshRepository,
      true,
    )
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it("caches results within the TTL and refreshes after expiration", async () => {
    const updatedAt = subDays(NOW, 7)
    repository.findEvidence.mockResolvedValueOnce(
      new Map([["cal-1", linkDeadEvidence()]]),
    )

    const opts = {
      lastUpdatedAtById: new Map([["cal-1", updatedAt]]),
      urlById: new Map([["cal-1", "https://ade.school.example/cal-1"]]),
    }

    const first = await service.findProblems(["cal-1"], opts)
    expect(first.get("cal-1")?.state).toBe(
      CalendarRefreshProblemStateEnum.LINK_DEAD,
    )
    expect(repository.findEvidence).toHaveBeenCalledTimes(1)

    const second = await service.findProblems(["cal-1"], opts)
    expect(second.get("cal-1")?.state).toBe(
      CalendarRefreshProblemStateEnum.LINK_DEAD,
    )
    expect(repository.findEvidence).toHaveBeenCalledTimes(1)

    // Advance past the 30s TTL.
    jest.setSystemTime(NOW.getTime() + 31_000)
    repository.findEvidence.mockResolvedValueOnce(new Map())
    const third = await service.findProblems(["cal-1"], opts)
    expect(third.get("cal-1")).toBeUndefined()
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })

  it("prevents a delayed in-flight read from resurrecting a stale problem after recordSuccess", async () => {
    const url = "https://ade.school.example/cal-1"
    const updatedAt = subDays(NOW, 7)
    const opts = {
      lastUpdatedAtById: new Map([["cal-1", updatedAt]]),
      urlById: new Map([["cal-1", url]]),
    }

    const delayedRead = deferred<Map<string, RefreshEvidence>>()
    repository.findEvidence
      .mockReturnValueOnce(delayedRead.promise)
      .mockResolvedValueOnce(new Map())

    // Start read before refresh succeeds.
    const inFlight = service.findProblems(["cal-1"], opts)

    // Refresh succeeds and invalidates while the read is still in flight.
    await service.recordSuccess("cal-1", url)

    // The slow pre-success DB read finally resolves with stale `link_dead`.
    delayedRead.resolve(new Map([["cal-1", linkDeadEvidence()]]))
    await inFlight

    // The next read MUST NOT see a resurrected cached `link_dead` problem.
    const fresh = await service.findProblems(["cal-1"], opts)
    expect(fresh.get("cal-1")).toBeUndefined()
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })

  it("prevents a delayed in-flight read from hiding a new problem after recordFailure", async () => {
    const url = "https://ade.school.example/cal-1"
    const updatedAt = subDays(NOW, 7)
    const opts = {
      lastUpdatedAtById: new Map([["cal-1", updatedAt]]),
      urlById: new Map([["cal-1", url]]),
    }

    const delayedRead = deferred<Map<string, RefreshEvidence>>()
    repository.findEvidence
      .mockReturnValueOnce(delayedRead.promise)
      .mockResolvedValueOnce(new Map([["cal-1", linkDeadEvidence()]]))

    const inFlight = service.findProblems(["cal-1"], opts)

    await service.recordFailure(
      { id: "cal-1", url, lastUpdatedAt: updatedAt },
      "http_client",
    )

    // Pre-failure read resolves with no problem.
    delayedRead.resolve(new Map())
    await inFlight

    // Subsequent read must re-query and surface the new `link_dead` problem.
    const fresh = await service.findProblems(["cal-1"], opts)
    expect(fresh.get("cal-1")?.state).toBe(
      CalendarRefreshProblemStateEnum.LINK_DEAD,
    )
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })

  it("invalidates same-host calendars and in-flight host reads while keeping other hosts cached", async () => {
    const updatedAt = subDays(NOW, 7)
    const urlA = "https://ade.school.example/a"
    const urlB = "https://ade.school.example/b"
    const urlOther = "https://other.univ.example/c"

    // Prime cache for cal-A (ade.school.example) and cal-C (other.univ.example).
    repository.findEvidence.mockResolvedValueOnce(
      new Map([
        ["cal-a", schoolSilentEvidence()],
        ["cal-c", schoolSilentEvidence()],
      ]),
    )
    const opts = {
      lastUpdatedAtById: new Map([
        ["cal-a", updatedAt],
        ["cal-c", updatedAt],
      ]),
      urlById: new Map([
        ["cal-a", urlA],
        ["cal-c", urlOther],
      ]),
    }
    const initial = await service.findProblems(["cal-a", "cal-c"], opts)
    expect(initial.get("cal-a")?.state).toBe(
      CalendarRefreshProblemStateEnum.SCHOOL_SILENT,
    )
    expect(initial.get("cal-c")?.state).toBe(
      CalendarRefreshProblemStateEnum.SCHOOL_SILENT,
    )

    // Another link on `ade.school.example` succeeds: cal-a must be invalidated,
    // while cal-c on `other.univ.example` remains cached.
    await service.recordSuccess("cal-b", urlB)

    const delayedHostRead = deferred<Map<string, RefreshEvidence>>()
    repository.findEvidence
      .mockReturnValueOnce(delayedHostRead.promise)
      .mockResolvedValueOnce(new Map())

    const inFlightA = service.findProblems(["cal-a", "cal-c"], opts)
    // Only cal-a should be queried; cal-c is served from cache.
    expect(repository.findEvidence).toHaveBeenLastCalledWith(["cal-a"], NOW)

    // Another same-host success occurs while cal-a's evidence query is in flight.
    await service.recordSuccess("cal-b-2", "https://ade.school.example/b2")
    delayedHostRead.resolve(new Map([["cal-a", schoolSilentEvidence()]]))
    await inFlightA

    // Delayed read did NOT populate cache for cal-a; next call re-queries cal-a only.
    const after = await service.findProblems(["cal-a", "cal-c"], opts)
    expect(after.get("cal-a")).toBeUndefined()
    expect(after.get("cal-c")?.state).toBe(
      CalendarRefreshProblemStateEnum.SCHOOL_SILENT,
    )
    expect(repository.findEvidence).toHaveBeenCalledTimes(3)
    expect(repository.findEvidence).toHaveBeenLastCalledWith(["cal-a"], NOW)
  })

  it("invalidates cached problems when lastUpdatedAt advances from a cross-process refresh", async () => {
    const url = "https://ade.school.example/cal-1"
    const oldUpdatedAt = subDays(NOW, 7)
    const refreshedAt = NOW

    repository.findEvidence
      .mockResolvedValueOnce(new Map([["cal-1", linkDeadEvidence()]]))
      .mockResolvedValueOnce(new Map())

    const stale = await service.findProblems(["cal-1"], {
      lastUpdatedAtById: new Map([["cal-1", oldUpdatedAt]]),
      urlById: new Map([["cal-1", url]]),
    })
    expect(stale.get("cal-1")?.state).toBe(
      CalendarRefreshProblemStateEnum.LINK_DEAD,
    )

    // Another process refreshed the calendar, advancing `calendar.lastUpdatedAt`.
    const refreshed = await service.findProblems(["cal-1"], {
      lastUpdatedAtById: new Map([["cal-1", refreshedAt]]),
      urlById: new Map([["cal-1", url]]),
    })
    expect(refreshed.get("cal-1")).toBeUndefined()
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })

  it("does not downgrade a newer lastUpdatedAt cache entry when an older read finishes late", async () => {
    const url = "https://ade.school.example/cal-1"
    const oldUpdatedAt = subDays(NOW, 7)
    const newUpdatedAt = NOW

    const slowOldRead = deferred<Map<string, RefreshEvidence>>()
    repository.findEvidence
      .mockReturnValueOnce(slowOldRead.promise)
      .mockResolvedValueOnce(new Map())

    const oldLookup = service.findProblems(["cal-1"], {
      lastUpdatedAtById: new Map([["cal-1", oldUpdatedAt]]),
      urlById: new Map([["cal-1", url]]),
    })

    // Newer request completes first and caches the fresh empty problem for `newUpdatedAt`.
    const freshLookup = await service.findProblems(["cal-1"], {
      lastUpdatedAtById: new Map([["cal-1", newUpdatedAt]]),
      urlById: new Map([["cal-1", url]]),
    })
    expect(freshLookup.get("cal-1")).toBeUndefined()

    // Now the older read finishes late.
    slowOldRead.resolve(new Map([["cal-1", linkDeadEvidence()]]))
    await oldLookup

    // Subsequent lookup with `newUpdatedAt` hits the fresh cache without re-querying.
    const next = await service.findProblems(["cal-1"], {
      lastUpdatedAtById: new Map([["cal-1", newUpdatedAt]]),
      urlById: new Map([["cal-1", url]]),
    })
    expect(next.get("cal-1")).toBeUndefined()
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })

  it("does not cache results when findEvidence fails", async () => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined)
    repository.findEvidence
      .mockRejectedValueOnce(new Error("db busy"))
      .mockResolvedValueOnce(new Map([["cal-1", linkDeadEvidence()]]))

    const failed = await service.findProblems(["cal-1"])
    expect(failed.size).toBe(0)

    const retried = await service.findProblems(["cal-1"])
    expect(retried.get("cal-1")?.state).toBe(
      CalendarRefreshProblemStateEnum.LINK_DEAD,
    )
    expect(repository.findEvidence).toHaveBeenCalledTimes(2)
  })
})
