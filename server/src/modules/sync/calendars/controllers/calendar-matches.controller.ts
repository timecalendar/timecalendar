import { Controller, HttpCode, Post } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import { NotOffered } from "modules/account/not-offered.guard"
import {
  CalendarMatchesAnswer,
  CalendarMatchesRequest,
} from "modules/sync/calendars/models/calendar-matches.model"

@Controller("v1/account/calendar-matches")
@ApiTags("Accounts")
@NotOffered()
export class CalendarMatchesController {
  @Post()
  @HttpCode(200)
  @SignedInRoute()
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
  matchCalendars(): Promise<CalendarMatchesAnswer> {
    throw new AccountException("NOT_OFFERED")
  }
}
