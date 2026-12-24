import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
import { Body, Controller, Get, HttpCode, Post } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { ACCOUNT_RATE_LIMITS } from "modules/account/account-rate-limits"
import { RequiresSync } from "modules/account/access/requires-sync"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import {
  SignedInPerson,
  SignedInRoute,
} from "modules/account/identity/account-identity.decorators"
import {
  AccountState,
  StartAccountRequest,
} from "modules/account/models/account-state.model"
import { AccountService } from "modules/account/services/account.service"

@Controller("v1/account")
@ApiTags("Accounts")
export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  @Get()
  @RateLimit(ACCOUNT_RATE_LIMITS.read)
  @SignedInRoute()
  @ApiOperation({
    summary: "Say whether the person signed in has an account",
    description:
      "Also answers during a pause and for a blocked account: deleting needs this id, and always works.",
  })
  @ApiOkResponse({ type: AccountState })
  @ApiAccountErrors("UNAUTHENTICATED", "TOO_MANY_REQUESTS", "NOT_OFFERED")
  getAccount(@SignedInPerson() person: AccountIdentity): Promise<AccountState> {
    return this.accounts.getState(person)
  }

  @Post()
  @HttpCode(200)
  @RateLimit(ACCOUNT_RATE_LIMITS.start)
  @SignedInRoute()
  // Below the line above, so its guard runs first: a pause asks the login server nothing.
  @RequiresSync({ anyVersion: true })
  @ApiOperation({
    summary: "Start the account of the person signed in",
    description:
      "Called only when the student confirms. Repeating it gives the same account.",
  })
  @ApiBody({ type: StartAccountRequest })
  @ApiOkResponse({ type: AccountState })
  @ApiAccountErrors(
    "INVALID_REQUEST",
    "UNAUTHENTICATED",
    "OTHER_ACCOUNT",
    "ACCOUNT_DELETED",
    "TOO_MANY_REQUESTS",
    "SYNC_PAUSED",
    "NEW_ACCOUNTS_PAUSED",
    "NOT_OFFERED",
  )
  startAccount(
    @SignedInPerson() identity: AccountIdentity,
    @Body() { person }: StartAccountRequest,
  ): Promise<AccountState> {
    return this.accounts.start(identity, person)
  }
}
