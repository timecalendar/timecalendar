import { inSeconds } from "config/observability/in-seconds"
import meter from "config/observability/meter"
import type { NextFunction, Request, Response } from "express"
import type { ImportOutcome } from "modules/import-failure/import-metrics"

const LOCAL = "importDuration"

/**
 * Times each request that `calendar_import_total` counts, from before its body is
 * read until its answer is sent. Mount it before the reader of the body.
 */
export const timeImports = () => {
  const duration = meter.createHistogram(
    "calendar_import_duration_seconds",
    inSeconds("Duration of a try to import a calendar, by outcome"),
  )

  return (_request: Request, response: Response, next: NextFunction) => {
    const startedAt = performance.now()
    response.locals[LOCAL] = (outcome: ImportOutcome) => {
      const record = () =>
        duration.record((performance.now() - startedAt) / 1000, { outcome })
      // The app may have stopped waiting: this import is slow, and it counts.
      if (response.closed) record()
      else response.once("close", record)
    }
    next()
  }
}

/** Tells how the import ended. A request without it is not an import. */
export const markImport = (response: Response, outcome: ImportOutcome) => {
  const record = response.locals[LOCAL] as
    | ((outcome: ImportOutcome) => void)
    | undefined
  record?.(outcome)
}
