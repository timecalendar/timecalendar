import { isRemovingData } from "@/config/data-removal"
import type { MigrationRepository } from "@/db/legacy-migration"

export interface OutboxDependencies {
  repository: MigrationRepository
  eligible: () => boolean
  now: () => Date
  send: (payload: string) => Promise<number>
}

// Resolves `true` once the outbox owes nothing: the install is not eligible, or
// every report has been delivered. A report waiting out its backoff (or a daily
// rejected-retry) still counts as owed, so the caller keeps polling for it.
export function createReportDelivery(
  d: OutboxDependencies,
): () => Promise<boolean> {
  let active: Promise<boolean> | undefined
  const drain = async (): Promise<boolean> => {
    if (
      isRemovingData() ||
      !d.eligible() ||
      d.repository.discardReportsIfErased()
    )
      return true
    for (const row of d.repository.pending(d.now().toISOString())) {
      if (!d.eligible()) return true
      const delay = Math.min(
        24 * 60 * 60_000,
        30_000 * 2 ** Math.min(row.attempt_count, 12),
      )
      d.repository.deliveryAttempt(
        row.report_id,
        new Date(d.now().getTime() + delay).toISOString(),
      )
      let status: number
      try {
        status = await d.send(row.payload_json)
      } catch {
        status = 0
      }
      // The request may already have reached the server. Erasure cancels it
      // best-effort and invalidates the whole batch, even on a late rejection.
      if (isRemovingData() || !d.repository.hasUndelivered()) return true
      if (status >= 200 && status < 300)
        d.repository.delivered(row.report_id, d.now().toISOString())
      else if ([400, 401, 403, 404, 413, 415, 422].includes(status)) {
        // A corrected app/server can retry a retained rejected item once a day.
        // The original immutable terminal report remains untouched.
        d.repository.reschedule(
          row.report_id,
          new Date(d.now().getTime() + 24 * 60 * 60_000).toISOString(),
        )
      }
    }
    return !d.repository.hasUndelivered()
  }
  return () => {
    if (!active)
      active = drain().finally(() => {
        active = undefined
      })
    return active
  }
}
