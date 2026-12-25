import dns from "node:dns"
import { isIP } from "node:net"
import { trace } from "@opentelemetry/api"
import { metrics, NodeSDK, tracing } from "@opentelemetry/sdk-node"
import { createNodeInstrumentations } from "./instrumentations"

// Runs in a process of its own. link-telemetry.test.ts serves the calendars, so
// that no server span mixes with the ones of the import.
const port = process.env.LINK_FIXTURE_PORT

// The network's answers, in place before the DNS instrumentation wraps lookup.
const answers: Record<string, string> = {
  "control.example": "192.0.2.7",
  "accepted.example": "127.0.0.1",
  "refused.example": "10.20.30.40",
}
dns.lookup = ((
  name: string,
  options: { all?: boolean },
  callback: (error: Error | null, ...answer: unknown[]) => void,
) => {
  // Like the real one, an address answers itself.
  const address = isIP(name) ? name : answers[name]
  if (!address)
    return callback(
      Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), {
        code: "ENOTFOUND",
      }),
    )
  if (options.all) return callback(null, [{ address, family: 4 }])
  callback(null, address, 4)
}) as never

async function run() {
  const spanExporter = new tracing.InMemorySpanExporter()
  const metricExporter = new metrics.InMemoryMetricExporter(
    metrics.AggregationTemporality.CUMULATIVE,
  )
  const metricReader = new metrics.PeriodicExportingMetricReader({
    exporter: metricExporter,
  })
  const sdk = new NodeSDK({
    // Else a span is given only once the computer is known: too late for the
    // first links.
    autoDetectResources: false,
    spanProcessors: [new tracing.SimpleSpanProcessor(spanExporter)],
    metricReaders: [metricReader],
    instrumentations: createNodeInstrumentations(),
  })
  sdk.start()

  const http = await import("node:http")
  const { CalendarSyncMetricsService } =
    await import("modules/calendar-sync/services/calendar-sync-metrics.service")
  const { CalendarSyncService } =
    await import("modules/calendar-sync/services/calendar-sync.service")
  const { FetchService } = await import("modules/fetch/services/fetch.service")

  const serialize = () =>
    spanExporter.getFinishedSpans().map((span) => ({
      name: span.name,
      scope: span.instrumentationScope.name,
      attributes: span.attributes,
      status: span.status,
      events: span.events,
      spanId: span.spanContext().spanId,
      parentSpanId: span.parentSpanContext?.spanId,
    }))

  const service = new CalendarSyncService(
    new FetchService([]),
    {} as never,
    {
      save: async () => ({ id: "calendar-1" }),
      recordSyncAttempt: async () => undefined,
      findOne: async () => ({ id: "calendar-1" }),
    } as never,
    { insertInitial: async () => undefined } as never,
    {} as never,
    { syncEventSubjects: async () => undefined } as never,
    { create: async () => undefined } as never,
    new CalendarSyncMetricsService(),
    {} as never,
    {
      recordSuccess: async () => undefined,
      recordFailure: async () => undefined,
    } as never,
  )

  const results: {
    url: string
    outcome?: string
    spans: ReturnType<typeof serialize>
  }[] = []
  for (const url of [
    `http://accepted.example:${port}/direct.ics`,
    `http://accepted.example:${port}/redirect.ics`,
    // Nothing listens there: the error message holds the address.
    "http://accepted.example:1/a.ics",
    "http://refused.example/a.ics",
    "http://10.20.30.40/a.ics",
    "http://missing.example/a.ics",
    // The code of a student, which must not reach a span.
    '{"jeton":"SECRETCODE","url":"http://accepted.example"}',
  ]) {
    spanExporter.reset()
    const outcome = await trace
      .getTracer("test")
      .startActiveSpan("caller", async (span) => {
        try {
          await service.sync({ url, customData: null, name: "Link" })
          return "success"
        } catch (error) {
          const { cause } = error as { cause?: { classification?: string } }
          return cause?.classification
        } finally {
          span.end()
        }
      })
    results.push({ url, outcome, spans: serialize() })
  }

  // The rest of the server keeps its automatic spans.
  spanExporter.reset()
  await new Promise((resolve) =>
    dns.lookup("control.example", { all: true }, resolve),
  )
  await new Promise((resolve) =>
    http.get(`http://127.0.0.1:${port}/direct.ics`, (response) =>
      response.resume().on("close", resolve),
    ),
  )
  const control = serialize()

  await metricReader.forceFlush()
  const counters = Object.fromEntries(
    metricExporter
      .getMetrics()
      .slice(-1)
      .flatMap(({ scopeMetrics }) => scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .filter(({ descriptor }) =>
        [
          "calendar_sync_fetch_outcome_total",
          "calendar_link_refused_total",
        ].includes(descriptor.name),
      )
      .map(({ descriptor, dataPoints }) => [
        descriptor.name,
        dataPoints.map(({ attributes, value }) => ({ attributes, value })),
      ]),
  )

  process.send?.({ results, control, counters })
  await sdk.shutdown()
}

run().catch((error) => {
  process.send?.({
    error:
      error instanceof Error ? (error.stack ?? error.message) : String(error),
  })
  process.exitCode = 1
})
