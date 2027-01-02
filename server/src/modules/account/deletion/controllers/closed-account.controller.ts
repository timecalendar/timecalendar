import { Public } from "@lyrolab/nest-shared/auth"
import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
import { Controller, Get, Param, ParseUUIDPipe } from "@nestjs/common"
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger"
import { ClosedAccountAnswer } from "modules/account/deletion/models/closed-account-answer.model"
import { ClosedAccountsService } from "modules/account/deletion/services/closed-accounts.service"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"

/**
 * For one address. A school can share one between many students, and a device
 * asks only when its session was refused.
 */
export const CLOSED_ACCOUNTS_LIMIT = 60

@Controller("v1/closed-accounts")
@Public()
@ApiTags("Accounts")
export class ClosedAccountController {
  constructor(private readonly closedAccounts: ClosedAccountsService) {}

  @Get(":id")
  @RateLimit({
    name: "closed-accounts",
    limit: CLOSED_ACCOUNTS_LIMIT,
    ttl: 60_000,
    key: "ip",
  })
  @ApiOperation({
    summary: "Say whether an account was deleted",
    description:
      "Public. A device asks it when its session was refused, to say the right sentence.",
  })
  @ApiParam({ name: "id", schema: { type: "string", format: "uuid" } })
  @ApiOkResponse({ type: ClosedAccountAnswer })
  @ApiAccountErrors("INVALID_REQUEST", "TOO_MANY_REQUESTS", "NOT_OFFERED")
  async wasAccountDeleted(
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ClosedAccountAnswer> {
    return { closed: await this.closedAccounts.isClosed(id) }
  }
}
