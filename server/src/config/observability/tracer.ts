import {
  createBoundedShutdown,
  createTelemetrySdk,
} from "@lyrolab/nest-shared/observability"
import { diag, DiagConsoleLogger, DiagLogLevel } from "@opentelemetry/api"
import { OTEL_ENABLED } from "config/constants"
import { exporters } from "./exporters"
import { createTelemetryOptions } from "./telemetry-options"

// createTelemetrySdk treats an unset OTEL_ENABLED as enabled; this service opts in.
const sdk = OTEL_ENABLED
  ? createTelemetrySdk(createTelemetryOptions(), process.env, exporters)
  : undefined

if (sdk) {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO)
  sdk.start()
}

export const shutdownObservability = createBoundedShutdown(sdk)
