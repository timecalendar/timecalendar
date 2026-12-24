import { Injectable } from "@nestjs/common"
import {
  ACCOUNT_METRICS,
  type FullDownloadReason,
} from "config/observability/account-metrics"
import meter from "config/observability/meter"
import type { ReadRequest } from "modules/sync/engine/read-request"
import { SYNC_KINDS } from "modules/sync/kinds/sync-kinds.model"
import type { SyncAnswer } from "modules/sync/models/sync-message.model"

const KNOWN_KINDS = new Set(SYNC_KINDS.map(({ kind }) => kind))

/** A label with a fixed number of values: a device can send any name. */
export const kindLabel = (kind: string | null): string =>
  kind !== null && KNOWN_KINDS.has(kind) ? kind : "unknown"

/** What the syncs that were answered did. The requests are in `reportSync`. */
@Injectable()
export class SyncMetrics {
  private readonly changes = meter.createCounter(ACCOUNT_METRICS.syncChanges, {
    description: "Changes received, by kind and by result",
    unit: "{changes}",
  })
  private readonly refusals = meter.createCounter(
    ACCOUNT_METRICS.syncRefusals,
    {
      description: "Items and fields refused, by kind and by reason",
      unit: "{refusals}",
    },
  )
  private readonly fullDownloads = meter.createCounter(
    ACCOUNT_METRICS.syncFullDownloads,
    {
      description:
        "Downloads of a whole account, as far as the server can tell",
      unit: "{downloads}",
    },
  )

  record(
    { changes }: ReadRequest,
    { results }: SyncAnswer,
    fullDownload?: FullDownloadReason,
  ) {
    // The results are those of the first changes, in the same order.
    results.forEach(({ status, refused = [] }, index) => {
      const kind = kindLabel(changes[index].kind)
      this.changes.add(1, { kind, result: status })
      for (const { reason } of refused) this.refusals.add(1, { kind, reason })
    })
    if (fullDownload) this.fullDownloads.add(1, { reason: fullDownload })
  }
}
