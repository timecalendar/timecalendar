import { Public } from "@lyrolab/nest-shared/auth"
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger"
import { Request, Response } from "express"
import {
  parseSyncMode,
  sendSerializedCalendars,
  SYNC_MODE_HEADER,
  withSyncAbortSignal,
} from "modules/calendar-sync/helpers/sync-http.helper"
import { SyncCalendarsV1Response } from "modules/calendar-sync/models/dto/sync-calendars-v1-response.dto"
import { SyncCalendarsDto } from "modules/calendar-sync/models/dto/sync-calendars.dto"
import { CalendarSyncAllService } from "modules/calendar-sync/services/calendar-sync-all.service"
import { pickEncoding } from "modules/shared/http/accept-encoding"

/**
 * `POST /calendars/sync` answers a bare array, which cannot say that a calendar
 * is missing, and an object there would break every installed app. That route
 * keeps its answer, and this one adds a status for each token.
 */
@Controller("v1/calendars")
@Public()
@ApiTags("Calendars")
export class CalendarSyncV1Controller {
  constructor(
    private readonly calendarSyncAllService: CalendarSyncAllService,
  ) {}

  @Post("sync")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Sync calendars, with a status for each token",
    description:
      "`found` means that the server has this calendar. Its classes are the last ones the server saved, even when the school does not answer or the refresh of this calendar fails for another reason. A calendar whose classes were never saved is `found` and is left out of `calendars`. `not_found` means only that the server has no calendar for this token. A fault that stops the whole answer is an error of the request, never a status.",
  })
  @ApiOkResponse({ type: SyncCalendarsV1Response })
  async syncCalendarsWithStatuses(
    @Body() payload: SyncCalendarsDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    await withSyncAbortSignal(request, response, async (signal) => {
      const serialized =
        await this.calendarSyncAllService.syncAllForUserSerialized(
          payload,
          { signal },
          {
            encoding: pickEncoding(request.headers?.["accept-encoding"]),
            withStatuses: true,
            ifNoneMatch: request.headers["if-none-match"],
            syncMode: parseSyncMode(request.headers?.[SYNC_MODE_HEADER]),
          },
        )
      sendSerializedCalendars(response, HttpStatus.OK, serialized)
    })
  }
}
