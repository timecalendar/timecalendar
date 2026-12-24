import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
import { Body, Controller, HttpCode, Post, UseFilters } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import {
  NamedAccount,
  NamedAccountRoute,
} from "modules/account/access/named-account"
import { RequiresSync } from "modules/account/access/requires-sync"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { Account } from "modules/account/models/account.entity"
import {
  CalendarMatchesAnswer,
  CalendarMatchesRequest,
} from "modules/sync/calendars/models/calendar-matches.model"
import { CalendarMatchesService } from "modules/sync/calendars/services/calendar-matches.service"
import {
  CALENDAR_MATCHES_RATE_LIMIT,
  TooManySyncsFilter,
} from "modules/sync/sync-rate-limit"

@Controller("v1/account/calendar-matches")
@ApiTags("Accounts")
@RequiresSync()
export class CalendarMatchesController {
  constructor(private readonly service: CalendarMatchesService) {}

  // The limit counts the requests of a person: see `SyncController`.
  @Post()
  @HttpCode(200)
  @UseFilters(TooManySyncsFilter)
  @RateLimit(CALENDAR_MATCHES_RATE_LIMIT)
  @NamedAccountRoute()
  @ApiOperation({
    summary: "Find which calendars of a device are already in the account",
    description: "Asked before joining. It stores nothing.",
  })
  @ApiBody({ type: CalendarMatchesRequest })
  @ApiOkResponse({ type: CalendarMatchesAnswer })
  @ApiAccountErrors(
    "INVALID_REQUEST",
    "UNAUTHENTICATED",
    "ACCOUNT_NOT_STARTED",
    "OTHER_ACCOUNT",
    "ACCOUNT_DELETED",
    "TOO_LARGE",
    "UPDATE_REQUIRED",
    "TOO_MANY_REQUESTS",
    "SYNC_PAUSED",
    "NOT_OFFERED",
  )
  async matchCalendars(
    @NamedAccount() account: Account,
    @Body() { tokens }: CalendarMatchesRequest,
  ): Promise<CalendarMatchesAnswer> {
    return { matches: await this.service.find(account.id, tokens) }
  }
}
