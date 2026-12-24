import { Controller, HttpCode, Post } from "@nestjs/common"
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
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import { NotOffered } from "modules/account/not-offered.guard"
import { SyncFieldsByKind } from "modules/sync/kinds/sync-kinds.model"
import { SyncAnswer, SyncRequest } from "modules/sync/models/sync-message.model"

@Controller("v1/sync")
@ApiTags("Sync")
@ApiExtraModels(SyncFieldsByKind)
@NotOffered()
export class SyncController {
  // Take the body as `unknown`: with a class, the global pipe would refuse the
  // field of a newer app. The route checks each change by itself.
  @Post()
  @HttpCode(200)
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
  sync(): Promise<SyncAnswer> {
    throw new AccountException("NOT_OFFERED")
  }
}
