import { type ArgumentsHost, Catch, type ExceptionFilter } from "@nestjs/common"
import { ThrottlerException } from "@nestjs/throttler"
import type { Response } from "express"
import { AccountException } from "modules/account/errors/account.exception"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

/** 60 requests a minute for each person, whatever the device or the account named. */
export const SYNC_RATE_LIMIT = {
  name: "sync",
  limit: SYNC_LIMITS.requestsPerMinute,
  ttl: 60_000,
}

/** Asked once when a device joins, and again when the network failed. */
export const CALENDAR_MATCHES_RATE_LIMIT = {
  name: "calendar-matches",
  limit: 10,
  ttl: 60_000,
}

/** Gives the refusal of the limiter our shape. It already set `Retry-After`. */
@Catch(ThrottlerException)
export class TooManySyncsFilter implements ExceptionFilter {
  catch(_error: ThrottlerException, host: ArgumentsHost) {
    const answer = new AccountException("TOO_MANY_REQUESTS")
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(answer.getStatus())
      .json(answer.getResponse())
  }
}
