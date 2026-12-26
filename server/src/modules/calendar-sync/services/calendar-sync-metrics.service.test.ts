const mockInstruments: Record<string, { add: jest.Mock; record: jest.Mock }> =
  {}

jest.mock("config/observability/meter", () => {
  const instrument = (name: string) =>
    (mockInstruments[name] ??= { add: jest.fn(), record: jest.fn() })
  return {
    __esModule: true,
    default: {
      createCounter: jest.fn((name: string) => instrument(name)),
      createHistogram: jest.fn((name: string) => instrument(name)),
      createLevel: jest.fn((name: string) => instrument(name)),
    },
  }
})

import { CalendarSyncMetricsService } from "./calendar-sync-metrics.service"

describe("CalendarSyncMetricsService", () => {
  it.each([
    ["success", "success"],
    ["service_unavailable", "transient_exhausted"],
    ["invalid_ical", "terminal"],
    ["cancelled", "cancelled"],
  ] as const)(
    "records one final %s fetch outcome",
    (classification, disposition) => {
      const service = new CalendarSyncMetricsService()
      const add = mockInstruments.calendar_sync_fetch_outcome_total.add
      add.mockClear()
      service.recordFetchOutcome(classification, disposition, {
        url: "https://edt.school.example/feed?token=secret",
        action: "update",
      })
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith(1, {
        classification,
        disposition,
        action: "update",
        host: "edt.school.example",
      })
    },
  )

  it("keeps fetch metric labels to the closed vocabulary", () => {
    const service = new CalendarSyncMetricsService()
    const attempt = mockInstruments.calendar_sync_upstream_attempt_total.add
    const outcome = mockInstruments.calendar_sync_fetch_outcome_total.add
    attempt.mockClear()
    outcome.mockClear()
    service.recordAttempt()
    // A new link that gave nothing proves no host: anybody can type one.
    service.recordFetchOutcome("rate_limited", "transient_exhausted", {
      url: "https://typed.example/feed?token=secret",
      action: "create",
    })
    expect(attempt.mock.calls).toEqual([[1]])
    expect(outcome.mock.calls).toEqual([
      [
        1,
        {
          classification: "rate_limited",
          disposition: "transient_exhausted",
          action: "create",
          host: "other",
        },
      ],
    ])
  })
  it.each([
    "success",
    "partial_deadline",
    "client_cancelled",
    "error",
  ] as const)("records the bounded %s outcome", (outcome) => {
    const service = new CalendarSyncMetricsService()
    service.recordBatch(
      1_500,
      outcome,
      {
        selected: 7,
        started: 3,
        completed: 3,
      },
      false,
    )

    expect(
      mockInstruments.calendar_sync_batch_outcome_total.add,
    ).toHaveBeenCalledWith(1, { outcome, background: false })
    expect(
      mockInstruments.calendar_sync_batch_duration_seconds.record,
    ).toHaveBeenCalledWith(1.5, { outcome, background: false })
  })

  it("uses only fixed phase, state, and outcome label values", async () => {
    const service = new CalendarSyncMetricsService()
    await service.measurePhase("candidate_selection", async () => undefined)
    service.recordBatch(
      10,
      "success",
      {
        selected: 2,
        started: 2,
        completed: 2,
      },
      true,
    )

    const attributes = Object.values(mockInstruments).flatMap((instrument) => [
      ...instrument.add.mock.calls.map((call) => call[1]),
      ...instrument.record.mock.calls.map((call) => call[1]),
    ])
    expect(attributes).not.toContainEqual(
      expect.objectContaining({ token: expect.anything() }),
    )
    expect(attributes).not.toContainEqual(
      expect.objectContaining({ url: expect.anything() }),
    )
    expect(attributes).toEqual(
      expect.arrayContaining([
        { phase: "candidate_selection" },
        { outcome: "success", background: true },
        { state: "selected", background: true },
        { state: "started", background: true },
        { state: "completed", background: true },
      ]),
    )
  })
})
