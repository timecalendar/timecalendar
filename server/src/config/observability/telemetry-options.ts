import type { StartTelemetryOptions } from "@lyrolab/nest-shared/observability"
import { createPathCleaner } from "./clean-paths"
import { createNodeInstrumentations } from "./instrumentations"

export const createTelemetryOptions = (): StartTelemetryOptions => ({
  serviceName: "timecalendar",
  instrumentations: createNodeInstrumentations(),
  extraSpanProcessors: [createPathCleaner()],
})
