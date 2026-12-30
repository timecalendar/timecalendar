import { OTEL_ENABLED } from "config/constants"

let shutdown: (() => Promise<void>) | undefined

// Lazy-load the OpenTelemetry SDK, exporters, and auto-instrumentations only
// when OTEL_ENABLED is true so disabled boots avoid loading ~40 OTel/gRPC
// packages (~200-650 ms boot time and ~35-50 MB RSS).
if (OTEL_ENABLED) {
  const { createBoundedShutdown, createTelemetrySdk } =
    require("@lyrolab/nest-shared/observability") as typeof import("@lyrolab/nest-shared/observability")
  const { diag, DiagConsoleLogger, DiagLogLevel } =
    require("@opentelemetry/api") as typeof import("@opentelemetry/api")
  const { exporters } = require("./exporters") as typeof import("./exporters")
  const { createTelemetryOptions } =
    require("./telemetry-options") as typeof import("./telemetry-options")

  // createTelemetrySdk treats an unset OTEL_ENABLED as enabled; this service opts in.
  const sdk = createTelemetrySdk(
    createTelemetryOptions(),
    process.env,
    exporters,
  )

  if (sdk) {
    diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO)
    sdk.start()
  }

  shutdown = createBoundedShutdown(sdk)
}

export const shutdownObservability = () =>
  shutdown ? shutdown() : Promise.resolve()
