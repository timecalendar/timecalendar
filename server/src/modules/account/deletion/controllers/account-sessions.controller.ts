import { Controller, HttpCode, Post } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import {
  SignOutOthersAnswer,
  SignOutOthersRequest,
} from "modules/account/deletion/models/sign-out-others.model"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import { NotOffered } from "modules/account/not-offered.guard"

@Controller("v1/account/sign-out-others")
@ApiTags("Accounts")
@NotOffered()
export class AccountSessionsController {
  @Post()
  @HttpCode(200)
  @SignedInRoute()
  @ApiOperation({
    summary: "End every other session of the person signed in",
    description:
      "The other phones and browsers stop within 5 minutes. It works while sync is paused.",
  })
  @ApiBody({ type: SignOutOthersRequest })
  @ApiOkResponse({ type: SignOutOthersAnswer })
  @ApiAccountErrors(
    "INVALID_REQUEST",
    "UNAUTHENTICATED",
    "ACCOUNT_NOT_STARTED",
    "OTHER_ACCOUNT",
    "ACCOUNT_DELETED",
    "TOO_MANY_REQUESTS",
    "NOT_OFFERED",
  )
  signOutOthers(): Promise<SignOutOthersAnswer> {
    throw new AccountException("NOT_OFFERED")
  }
}
