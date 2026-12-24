import { createTelemetrySdk } from "@lyrolab/nest-shared/observability"
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base"
import { createTelemetryOptions } from "./telemetry-options"

// Runs in a process of its own: the instrumentations must start before Nest.
// The telemetry is the one of the server, with an exporter that keeps the spans.
const id = process.env.ACCOUNT_FIXTURE_ID

async function run() {
  const exporter = new InMemorySpanExporter()
  const nowhere = {
    export: (_items: unknown, done: (result: { code: number }) => void) =>
      done({ code: 0 }),
    forceFlush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  }
  const sdk = createTelemetrySdk(
    createTelemetryOptions(),
    { OTEL_ENABLED: "true" },
    {
      trace: () => exporter,
      metric: () => nowhere,
      log: () => nowhere,
    },
  )!
  sdk.start()

  const { NestFactory } = await import("@nestjs/core")
  const { Module } = await import("@nestjs/common")
  // The controller alone: its module needs a database and Redis.
  const { ClosedAccountController } =
    await import("modules/account/deletion/controllers/closed-account.controller")
  const { ClosedAccountsService } =
    await import("modules/account/deletion/services/closed-accounts.service")
  const { RATE_LIMIT_MODULE_OPTIONS, RATE_LIMIT_STORAGE } =
    await import("@lyrolab/nest-shared/rate-limit")
  class FixtureModule {}
  Module({
    controllers: [ClosedAccountController],
    providers: [
      {
        provide: ClosedAccountsService,
        useValue: { isClosed: () => Promise.resolve(true) },
      },
      { provide: RATE_LIMIT_MODULE_OPTIONS, useValue: {} },
      {
        provide: RATE_LIMIT_STORAGE,
        useValue: { increment: () => Promise.resolve({ isBlocked: false }) },
      },
    ],
  })(FixtureModule)

  const app = await NestFactory.create(FixtureModule, { logger: false })
  await app.listen(0, "127.0.0.1")
  const statuses: number[] = []
  for (const path of [
    `/v1/closed-accounts/${id}`,
    `/V1/closed-accounts/${id}/?from=mail`,
    "/v1/unknown",
  ])
    statuses.push(await get(`${await app.getUrl()}${path}`))
  await app.close()

  // Ends what the batch still holds.
  const spans: object[] = []
  exporter.shutdown = async () => undefined
  await sdk.shutdown()
  for (const span of exporter.getFinishedSpans())
    spans.push({
      name: span.name,
      kind: span.kind,
      scope: span.instrumentationScope.name,
      attributes: span.attributes,
      events: span.events,
      status: span.status,
    })
  process.send?.({ statuses, spans })
}

const get = async (url: string) => {
  const http = await import("node:http")
  return new Promise<number>((resolve, reject) => {
    http
      .get(url, { agent: false }, (response) => {
        response.resume().on("end", () => resolve(response.statusCode!))
      })
      .on("error", reject)
  })
}

run().catch((error) => {
  process.send?.({
    error:
      error instanceof Error ? (error.stack ?? error.message) : String(error),
  })
  process.exitCode = 1
})
