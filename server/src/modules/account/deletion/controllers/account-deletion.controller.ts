import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
import { Body, Controller, Delete } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { ACCOUNT_RATE_LIMITS } from "modules/account/account-rate-limits"
import {
  NamedAccount,
  NamedAccountRoute,
} from "modules/account/access/named-account"
import {
  DeleteAccountAnswer,
  DeleteAccountRequest,
} from "modules/account/deletion/models/delete-account.model"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { Account } from "modules/account/models/account.entity"

@Controller("v1/account")
@ApiTags("Accounts")
export class AccountDeletionController {
  constructor(private readonly deletion: AccountDeletionService) {}

  @Delete()
  @RateLimit(ACCOUNT_RATE_LIMITS.delete)
  @NamedAccountRoute()
  @ApiOperation({
    summary: "Delete the account of the person signed in",
    description: "It works while sync is paused.",
  })
  @ApiBody({ type: DeleteAccountRequest })
  @ApiOkResponse({ type: DeleteAccountAnswer })
  @ApiAccountErrors(
    "INVALID_REQUEST",
    "UNAUTHENTICATED",
    "ACCOUNT_NOT_STARTED",
    "OTHER_ACCOUNT",
    "OTHER_PERSON",
    "ACCOUNT_DELETED",
    "TOO_MANY_REQUESTS",
    "NOT_OFFERED",
  )
  deleteAccount(
    @NamedAccount() account: Account,
    @Body() { appleConfirmation }: DeleteAccountRequest,
  ): Promise<DeleteAccountAnswer> {
    return this.deletion.deleteOnRequest(account, appleConfirmation)
  }
}
