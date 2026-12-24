import { Controller, Delete } from "@nestjs/common"
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import {
  DeleteAccountAnswer,
  DeleteAccountRequest,
} from "modules/account/deletion/models/delete-account.model"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import { NotOffered } from "modules/account/not-offered.guard"

@Controller("v1/account")
@ApiTags("Accounts")
@NotOffered()
export class AccountDeletionController {
  @Delete()
  @SignedInRoute()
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
  deleteAccount(): Promise<DeleteAccountAnswer> {
    throw new AccountException("NOT_OFFERED")
  }
}
