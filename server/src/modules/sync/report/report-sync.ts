import { createHash, randomBytes } from "node:crypto"
import { Logger } from "@nestjs/common"
import type { NextFunction, Request, Response } from "express"
import {
  ACCOUNT_METRICS,
  type RequestOutcome,
} from "config/observability/account-metrics"
import {
  boundVersions,
  CLIENT_HEADER,
  parseClient,
} from "config/observability/client-requests"
import meter from "config/observability/meter"
import type {
  SyncAnswer,
  SyncRequest,
} from "modules/sync/models/sync-message.model"
import { kindLabel } from "modules/sync/report/sync-metrics.service"

const OUTCOMES: Record<number, RequestOutcome | undefined> = {
  410: "deleted",
  426: "too_old",
  503: "paused",
}

const outcomeOf = (res: Response): RequestOutcome => {
  const status = res.statusCode
  // The connection closed while the server was still working.
  if (status < 400) return res.writableFinished ? "ok" : "error"
  return OUTCOMES[status] ?? (status < 500 ? "refused" : "error")
}

/** "task=2 subject=1", the most frequent first. */
const count = (names: string[]) => {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return (
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([name, number]) => `${name}=${number}`)
      .join(" ") || "none"
  )
}

const LOCAL = "syncReport"

/** What the line of a request may say: numbers, and a hash of the account. */
export const describeSync = (
  res: Response,
  { account, changes }: SyncRequest,
  { results, records, more, restart }: SyncAnswer,
) => {
  const hash = createHash("sha256")
    .update(account.toLowerCase())
    .digest("hex")
    .slice(0, 12)
  res.locals[LOCAL] = [
    `account ${hash}`,
    `changes ${count(changes.map(({ kind }) => kindLabel(kind)))}`,
    `results ${count(results.map(({ status }) => status))}`,
    `records ${records.length}`,
    ...(restart ? ["restart"] : []),
    ...(more ? ["more"] : []),
  ].join(", ")
}

/**
 * Counts and times each request to `/v1/sync`, also those a guard or the reader
 * of the body refused, and writes one line for it. Mount it before that reader.
 */
export const reportSync = () => {
  const logger = new Logger("Sync")
  const requests = meter.createCounter(ACCOUNT_METRICS.syncRequests, {
    description: "Sync requests, by outcome, platform and version",
    unit: "{requests}",
  })
  const duration = meter.createHistogram(ACCOUNT_METRICS.syncDuration, {
    description: "Duration of the sync requests, by outcome",
    unit: "s",
  })
  const boundedVersion = boundVersions()

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST") return next()
    const startedAt = performance.now()
    const id = randomBytes(4).toString("hex")
    res.once("close", () => {
      const seconds = (performance.now() - startedAt) / 1000
      const outcome = outcomeOf(res)
      const client = parseClient(req.get(CLIENT_HEADER))
      const version = boundedVersion(client)
      requests.add(1, { outcome, platform: client.platform, version })
      duration.record(seconds, { outcome })
      logger.log(
        [
          `Sync ${id}: ${outcome} (${res.statusCode})`,
          `${client.platform} ${version}`,
          `${Math.round(seconds * 1000)} ms`,
          res.locals[LOCAL] as string | undefined,
        ]
          .filter(Boolean)
          .join(", "),
      )
    })
    next()
  }
}
