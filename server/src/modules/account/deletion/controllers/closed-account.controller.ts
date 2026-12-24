import { Controller, Get } from "@nestjs/common"
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger"
import { ClosedAccountAnswer } from "modules/account/deletion/models/closed-account-answer.model"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountException } from "modules/account/errors/account.exception"
import { NotOffered } from "modules/account/not-offered.guard"

@Controller("v1/closed-accounts")
@ApiTags("Accounts")
@NotOffered()
export class ClosedAccountController {
  @Get(":id")
  @ApiOperation({
    summary: "Say whether an account was deleted",
    description:
      "Public. A device asks it when its session was refused, to say the right sentence.",
  })
  @ApiParam({ name: "id", schema: { type: "string", format: "uuid" } })
  @ApiOkResponse({ type: ClosedAccountAnswer })
  @ApiAccountErrors("INVALID_REQUEST", "TOO_MANY_REQUESTS", "NOT_OFFERED")
  wasAccountDeleted(): Promise<ClosedAccountAnswer> {
    throw new AccountException("NOT_OFFERED")
  }
}
