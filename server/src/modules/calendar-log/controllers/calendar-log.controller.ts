import { Public } from "@lyrolab/nest-shared/auth"
import { Body, Controller, HttpCode, Post, Res } from "@nestjs/common"
import { ApiOperation, ApiTags } from "@nestjs/swagger"
import { Response } from "express"
import { CalendarLogService } from "modules/calendar-log/services/calendar-log.service"
import { GetCalendarLogsDto } from "modules/calendar-log/models/dto/get-calendar-logs.dto"
import { CalendarLogGet } from "modules/calendar-log/models/dto/calendar-log-get.dto"

@Controller("calendar-logs")
@Public()
@ApiTags("Calendar Logs")
export class CalendarLogController {
  constructor(private readonly service: CalendarLogService) {}

  @Post("search")
  @HttpCode(200)
  @ApiOperation({ summary: "Get calendar logs for given tokens" })
  async getCalendarLogs(
    @Body() payload: GetCalendarLogsDto,
    @Res({ passthrough: true }) response?: Response,
  ): Promise<CalendarLogGet[]> {
    if (
      response &&
      typeof response.setHeader === "function" &&
      typeof response.send === "function" &&
      typeof this.service.getCalendarLogsSerialized === "function"
    ) {
      const json = await this.service.getCalendarLogsSerialized(payload)
      response.setHeader("Content-Type", "application/json; charset=utf-8")
      response.status(200).send(json)
      return undefined as unknown as CalendarLogGet[]
    }
    return this.service.getCalendarLogs(payload)
  }
}
