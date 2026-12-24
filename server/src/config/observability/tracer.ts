import { startTelemetry } from "@lyrolab/nest-shared/observability"
import { OTEL_ENABLED } from "config/constants"
import { createTelemetryOptions } from "./telemetry-options"

// startTelemetry treats an unset OTEL_ENABLED as enabled; this service opts in.
const telemetry = OTEL_ENABLED
  ? startTelemetry(createTelemetryOptions())
  : undefined

export const shutdownObservability = () =>
  telemetry?.shutdown() ?? Promise.resolve()
