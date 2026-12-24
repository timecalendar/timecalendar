import { Controller, Get, HttpCode, Post } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import {
  AccountState,
  StartAccountRequest,
} from "modules/account/models/account-state.model"
import { NotOffered } from "modules/account/not-offered.guard"

@Controller("v1/account")
@ApiTags("Accounts")
@NotOffered()
export class AccountController {
  @Get()
  @SignedInRoute()
  @ApiOperation({ summary: "Say whether the person signed in has an account" })
  @ApiOkResponse({ type: AccountState })
  @ApiAccountErrors(
    "UNAUTHENTICATED",
    "TOO_MANY_REQUESTS",
    "SYNC_PAUSED",
    "NOT_OFFERED",
  )
  getAccount(): Promise<AccountState> {
    throw new AccountException("NOT_OFFERED")
  }

  @Post()
  @HttpCode(200)
  @SignedInRoute()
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
  startAccount(): Promise<AccountState> {
    throw new AccountException("NOT_OFFERED")
  }
}
