import {
  Body,
  Controller,
  HttpCode,
  Post,
  Res,
  UseFilters,
} from "@nestjs/common"
import {
  ApiBody,
  ApiExtraModels,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger"
import { CLIENT_HEADER } from "config/observability/client-requests"
import {
  NamedAccount,
  NamedAccountRoute,
} from "modules/account/access/named-account"
import { RequiresSync } from "modules/account/access/requires-sync"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { Account } from "modules/account/models/account.entity"
import { preSerializedJsonOf } from "modules/sync/engine/sync-page"
import { SyncService } from "modules/sync/engine/sync.service"
import { SyncFieldsByKind } from "modules/sync/kinds/sync-kinds.model"
import { SyncAnswer, SyncRequest } from "modules/sync/models/sync-message.model"
import { describeSync } from "modules/sync/report/report-sync"
import {
  SYNC_RATE_LIMIT,
  TooManySyncsFilter,
} from "modules/sync/sync-rate-limit"
import type { Response } from "express"

@Controller("v1/sync")
@ApiTags("Sync")
@ApiExtraModels(SyncFieldsByKind)
@RequiresSync()
export class SyncController {
  constructor(private readonly service: SyncService) {}

  @Post()
  @HttpCode(200)
  @UseFilters(TooManySyncsFilter)
  @NamedAccountRoute(SYNC_RATE_LIMIT)
  @ApiOperation({
    summary: "Send changes and receive what is new",
    description:
      "Without changes and from position 0, a plain download. A repeated request gets the same result.",
  })
  @ApiHeader({
    name: CLIENT_HEADER,
    required: false,
    description:
      "The app and its version. Below the minimum version, the answer is `UPDATE_REQUIRED`.",
    example: "TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)",
  })
  @ApiBody({ type: SyncRequest })
  @ApiOkResponse({ type: SyncAnswer })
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
  async sync(
    @NamedAccount() account: Account,
    // `unknown`: with a class, the global pipe would refuse the field of a newer
    // app. The service checks each change by itself.
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const answer = await this.service.sync(account, body, undefined, account)
    describeSync(res, body as SyncRequest, answer)
    const json = preSerializedJsonOf(answer)
    if (json !== undefined) {
      res.status(200).type("application/json; charset=utf-8").send(json)
      return
    }
    res.status(200).json(answer)
  }
}
