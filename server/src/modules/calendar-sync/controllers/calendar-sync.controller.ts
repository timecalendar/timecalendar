import { Body, Controller, HttpStatus, Post, Req, Res } from "@nestjs/common"
import { ApiOperation, ApiTags } from "@nestjs/swagger"
import { Request, Response } from "express"
import {
  sendSerializedCalendars,
  withSyncAbortSignal,
} from "modules/calendar-sync/helpers/sync-http.helper"
import { CreateCalendarDto } from "modules/calendar-sync/models/dto/create-calendar.dto"
import { SyncCalendarsDto } from "modules/calendar-sync/models/dto/sync-calendars.dto"
import { CalendarSyncAllService } from "modules/calendar-sync/services/calendar-sync-all.service"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"
import { acceptsGzip } from "modules/shared/http/accept-encoding"

@Controller("calendars")
@ApiTags("Calendars")
export class CalendarSyncController {
  constructor(
    private readonly service: CalendarSyncService,
    private readonly calendarSyncAllService: CalendarSyncAllService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a calendar" })
  createCalendar(@Body() payload: CreateCalendarDto) {
    return this.service.createCalendar(payload)
  }

  @Post("sync")
  @ApiOperation({ summary: "Sync calendars" })
  async syncCalendars(
    @Body() payload: SyncCalendarsDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CalendarWithContent[]> {
    return withSyncAbortSignal(request, response, async (signal) => {
      const useSerializedFastPath =
        typeof response?.setHeader === "function" &&
        typeof response?.end === "function" &&
        typeof this.calendarSyncAllService.supportsSerializedFastPath ===
          "function" &&
        this.calendarSyncAllService.supportsSerializedFastPath()

      if (!useSerializedFastPath) {
        return this.calendarSyncAllService.syncAllForUser(payload, { signal })
      }

      const serialized =
        await this.calendarSyncAllService.syncAllForUserSerialized(
          payload,
          { signal },
          { wantsGzip: acceptsGzip(request.headers?.["accept-encoding"]) },
        )
      sendSerializedCalendars(response, HttpStatus.CREATED, serialized)
      return undefined as unknown as CalendarWithContent[]
    })
  }
}
