import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
import { Controller, HttpCode, Post } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { ACCOUNT_RATE_LIMITS } from "modules/account/account-rate-limits"
import { NamedAccountRoute } from "modules/account/access/named-account"
import {
  SignOutOthersAnswer,
  SignOutOthersRequest,
} from "modules/account/deletion/models/sign-out-others.model"
import { AccountSessionsService } from "modules/account/deletion/services/account-sessions.service"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import { SignedInPerson } from "modules/account/identity/account-identity.decorators"

@Controller("v1/account/sign-out-others")
@ApiTags("Accounts")
export class AccountSessionsController {
  constructor(private readonly sessions: AccountSessionsService) {}

  @Post()
  @HttpCode(200)
  @RateLimit(ACCOUNT_RATE_LIMITS.signOutOthers)
  @NamedAccountRoute()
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
  async signOutOthers(
    @SignedInPerson() person: AccountIdentity,
  ): Promise<SignOutOthersAnswer> {
    await this.sessions.signOutOthers(person)
    return { currentSessionKept: true }
  }
}
