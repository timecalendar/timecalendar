import type { NextFunction, Request, Response } from "express"
import type { AccountErrorCode } from "modules/account/errors/account-error.model"
import { ACCOUNT_METRICS, type RequestOutcome } from "./account-metrics"
import meter from "./meter"

const OUTCOMES: Partial<Record<AccountErrorCode, RequestOutcome>> = {
  SYNC_PAUSED: "paused",
  NEW_ACCOUNTS_PAUSED: "paused",
  NOT_OFFERED: "paused",
  UPDATE_REQUIRED: "too_old",
  ACCOUNT_DELETED: "deleted",
}

/** Tells the metrics which error the answer carries: a status is not enough. */
export const markAnswer = (response: Response, code: AccountErrorCode) => {
  response.locals.accountErrorCode = code
}

/** Also for the metrics of `/v1/sync`, whose alerts count only `error`. */
export const getOutcome = (response: Response): RequestOutcome => {
  const code = response.locals.accountErrorCode as AccountErrorCode | undefined
  const known = code && OUTCOMES[code]
  if (known) return known
  if (response.statusCode >= 500) return "error"
  return response.statusCode >= 400 ? "refused" : "ok"
}

/**
 * Counts and times the requests about an account. `route` is the pattern of the
 * route, never the address: `GET /v1/closed-accounts/:id`. An address that no
 * route answers is `other`, and so is a body that cannot be read.
 */
export const measureAccountRequests = () => {
  const counter = meter.createCounter(ACCOUNT_METRICS.accountRequests, {
    description: "Count of the requests about an account, by outcome",
    unit: "{requests}",
  })
  const histogram = meter.createHistogram(
    ACCOUNT_METRICS.accountRequestDuration,
    {
      description: "Duration of the requests about an account",
      unit: "s",
      // The default ones are made for milliseconds.
      advice: {
        explicitBucketBoundaries: [
          0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
        ],
      },
    },
  )

  return (request: Request, response: Response, next: NextFunction) => {
    const start = performance.now()
    response.once("finish", () => {
      const route = request.route as { path: string } | undefined
      const labels = {
        route: route ? `${request.method} ${route.path}` : "other",
        outcome: getOutcome(response),
      }
      counter.add(1, labels)
      histogram.record((performance.now() - start) / 1000, labels)
    })
    next()
  }
}
