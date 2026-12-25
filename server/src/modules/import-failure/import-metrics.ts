import meter from "config/observability/meter"
import type { Client } from "config/observability/client-requests"
import { ImportFailureReason } from "modules/import-failure/import-failure.model"

export type ImportOutcome = "success" | ImportFailureReason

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

const corrections = meter.createCounter("calendar_link_corrected_total", {
  description:
    "Pasted links that failed and were tried again as we understood them, by rule. A link can count for several rules.",
  unit: "{links}",
})

export const recordCorrection = (rules: readonly string[], worked: boolean) => {
  for (const rule of rules)
    corrections.add(1, { rule, outcome: worked ? "success" : "failure" })
}

/**
 * Tells if the recovery works: `calendar_import_recovered_total{reason}` over
 * `calendar_import_total{outcome=reason, after_failure="false"}`. Installed apps
 * that send no `firstFailure` count as first tries. Nothing of the link or the
 * student is counted.
 */
export const recordImport = (
  outcome: ImportOutcome,
  platform: Client["platform"],
  firstFailure?: string | null,
) => {
  imports.add(1, {
    outcome,
    platform,
    after_failure: String(!!firstFailure),
  })
  if (outcome === "success" && firstFailure)
    recoveries.add(1, { reason: boundReason(firstFailure), platform })
}
