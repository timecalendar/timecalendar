import { Public } from "@lyrolab/nest-shared/auth"
import { Body, Controller, HttpStatus, Post, Req, Res } from "@nestjs/common"
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger"
import {
  CLIENT_HEADER,
  parseClient,
} from "config/observability/client-requests"
import { Request, Response } from "express"
import {
  parseSyncMode,
  sendSerializedCalendars,
  SYNC_MODE_HEADER,
  withSyncAbortSignal,
} from "modules/calendar-sync/helpers/sync-http.helper"
import { CreateCalendarDto } from "modules/calendar-sync/models/dto/create-calendar.dto"
import { SyncCalendarsDto } from "modules/calendar-sync/models/dto/sync-calendars.dto"
import { CalendarSyncAllService } from "modules/calendar-sync/services/calendar-sync-all.service"
import { CalendarSyncService } from "modules/calendar-sync/services/calendar-sync.service"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"
import { CreateCalendarRepDto } from "modules/calendar-sync/models/dto/create-calendar-rep.dto"
import { markImport } from "modules/import-failure/import-duration"
import { ImportFailedException } from "modules/import-failure/import-failure"
import {
  ImportFailureReason,
  ImportFailureRep,
} from "modules/import-failure/import-failure.model"
import {
  type ImportOutcome,
  recordImport,
} from "modules/import-failure/import-metrics"
import { pickEncoding } from "modules/shared/http/accept-encoding"

@Controller("calendars")
@Public()
@ApiTags("Calendars")
export class CalendarSyncController {
  constructor(
    private readonly service: CalendarSyncService,
    private readonly calendarSyncAllService: CalendarSyncAllService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a calendar" })
  @ApiCreatedResponse({ type: CreateCalendarRepDto })
  @ApiBadRequestResponse({
    type: ImportFailureRep,
    description: "The link gave no calendar. Nothing is saved.",
  })
  async createCalendar(
    @Body() payload: CreateCalendarDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CreateCalendarRepDto> {
    const { platform } = parseClient(request.get(CLIENT_HEADER))
    const report = (outcome: ImportOutcome) => {
      recordImport(outcome, platform, payload.firstFailure)
      markImport(response, outcome)
    }
    try {
      const created = await this.service.createCalendar(payload)
      report("success")
      return created
    } catch (error) {
      report(
        error instanceof ImportFailedException
          ? error.importFailure.reason
          : ImportFailureReason.Unknown,
      )
      throw error
    }
  }

  @Post("sync")
  @ApiOperation({ summary: "Sync calendars" })
  async syncCalendars(
    @Body() payload: SyncCalendarsDto,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<CalendarWithContent[]> {
    return withSyncAbortSignal(request, response, async (signal) => {
      const useSerializedFastPath =
        typeof response?.setHeader === "function" &&
        typeof response?.end === "function" &&
        typeof this.calendarSyncAllService.supportsSerializedFastPath ===
          "function" &&
        this.calendarSyncAllService.supportsSerializedFastPath()

      const syncMode = parseSyncMode(request.headers?.[SYNC_MODE_HEADER])
      if (!useSerializedFastPath) {
        const result = await this.calendarSyncAllService.syncAllForUser(
          payload,
          { signal },
          { syncMode },
        )
        if (typeof response?.json === "function") {
          response.status(HttpStatus.CREATED).json(result)
          return undefined as unknown as CalendarWithContent[]
        }
        return result
      }

      const serialized =
        await this.calendarSyncAllService.syncAllForUserSerialized(
          payload,
          { signal },
          {
            encoding: pickEncoding(request.headers?.["accept-encoding"]),
            ifNoneMatch: request.headers?.["if-none-match"],
            syncMode,
          },
        )
      sendSerializedCalendars(response, HttpStatus.CREATED, serialized)
      return undefined as unknown as CalendarWithContent[]
    })
  }
}
