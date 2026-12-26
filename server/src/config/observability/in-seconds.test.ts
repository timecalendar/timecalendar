import { metrics as api } from "@opentelemetry/api"
import { metrics } from "@opentelemetry/sdk-node"

describe("a duration in seconds", () => {
  it("can be told apart at half a second and at two", async () => {
    const exporter = new metrics.InMemoryMetricExporter(
      metrics.AggregationTemporality.DELTA,
    )
    const provider = new metrics.MeterProvider({
      readers: [new metrics.PeriodicExportingMetricReader({ exporter })],
    })
    api.setGlobalMeterProvider(provider)

    // A meter that was made before the provider measures nothing.
    jest.resetModules()
    const { CalendarSyncMetricsService } =
      await import("modules/calendar-sync/services/calendar-sync-metrics.service")
    const { timeImports, markImport } =
      await import("modules/import-failure/import-duration")
    const { reportSync } = await import("modules/sync/report/report-sync")

    const refreshes = new CalendarSyncMetricsService()
    refreshes.recordBatch(
      700,
      "success",
      {
        selected: 1,
        started: 1,
        completed: 1,
      },
      false,
    )
    await refreshes.measurePhase("calendar_work", async () => undefined)
    const request = { method: "POST", get: () => undefined } as never
    const response = {
      locals: {},
      statusCode: 200,
      closed: true,
      writableFinished: true,
      once: (_event: "close", listener: () => void) => listener(),
    } as never
    timeImports()(request, response, () => undefined)
    markImport(response, "success")
    reportSync()(request, response, () => undefined)
    await provider.forceFlush()

    const edges = new Map(
      exporter
        .getMetrics()
        .flatMap(({ scopeMetrics }) => scopeMetrics)
        .flatMap((scope) => scope.metrics)
        .filter(({ descriptor }) => descriptor.unit === "s")
        .map(({ descriptor, dataPoints }) => [
          descriptor.name,
          (dataPoints[0].value as { buckets: { boundaries: number[] } }).buckets
            .boundaries,
        ]),
    )
    expect([...edges.keys()].sort()).toEqual([
      "calendar_import_duration_seconds",
      "calendar_sync_batch_duration_seconds",
      "calendar_sync_phase_duration_seconds",
      "sync_duration_seconds",
    ])
    for (const [name, boundaries] of edges)
      expect([name, boundaries]).toEqual([
        name,
        expect.arrayContaining([0.5, 2, 15]),
      ])
    await provider.shutdown()
  })
})
