import { RateLimit } from "@lyrolab/nest-shared/rate-limit"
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
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import {
  SignedInPerson,
  SignedInRoute,
} from "modules/account/identity/account-identity.decorators"
import { NotOffered } from "modules/account/not-offered.guard"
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
@NotOffered()
export class SyncController {
  constructor(private readonly service: SyncService) {}

  // The limit counts the requests of a person: it comes after the token check,
  // so its line is above. A decorator below runs first.
  @Post()
  @HttpCode(200)
  @UseFilters(TooManySyncsFilter)
  @RateLimit(SYNC_RATE_LIMIT)
  @SignedInRoute()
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
    @SignedInPerson() person: AccountIdentity,
    // `unknown`: with a class, the global pipe would refuse the field of a newer
    // app. The service checks each change by itself.
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SyncAnswer> {
    const answer = await this.service.sync(person, body)
    describeSync(res, body as SyncRequest, answer)
    return answer
  }
}
