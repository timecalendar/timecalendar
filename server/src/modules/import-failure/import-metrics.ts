import meter from "config/observability/meter"
import type { Client } from "config/observability/client-requests"
import { ImportFailureReason } from "modules/import-failure/import-failure.model"

const reasons = new Set<string>(Object.values(ImportFailureReason))

/** A later app can send a reason this server does not know. */
const boundReason = (reason: string) =>
  reasons.has(reason) ? reason : ImportFailureReason.Unknown

const imports = meter.createCounter("calendar_import_total", {
  description:
    "Tries to import a calendar, by outcome. `after_failure` is true when the same import already failed once.",
  unit: "{imports}",
})
const recoveries = meter.createCounter("calendar_import_recovered_total", {
  description:
    "Imports that worked after a failure, by the reason of the first failure",
  unit: "{imports}",
})

/**
 * Tells if the recovery works: `calendar_import_recovered_total{reason}` over
 * `calendar_import_total{outcome=reason, after_failure="false"}`. Installed apps
 * that send no `firstFailure` count as first tries. Nothing of the link or the
 * student is counted.
 */
export const recordImport = (
  outcome: "success" | ImportFailureReason,
  platform: Client["platform"],
  firstFailure?: string,
) => {
  imports.add(1, {
    outcome,
    platform,
    after_failure: String(firstFailure !== undefined),
  })
  if (outcome === "success" && firstFailure !== undefined)
    recoveries.add(1, { reason: boundReason(firstFailure), platform })
}
