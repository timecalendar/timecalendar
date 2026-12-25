import { ApiProperty } from "@nestjs/swagger"
import { CalendarRefreshProblem } from "modules/calendar/models/dto/calendar-refresh-problem.dto"

export enum CalendarStatusEnum {
  /**
   * The server has this calendar. Its classes are the last ones it saved, even
   * when the refresh of this calendar failed.
   */
  FOUND = "found",
  /** The server has no calendar for this token. */
  NOT_FOUND = "not_found",
}

export class CalendarStatus {
  token: string

  @ApiProperty({ enum: CalendarStatusEnum, enumName: "CalendarStatusEnum" })
  status: CalendarStatusEnum

  /**
   * Only when the refresh of this calendar has failed for days and the reason is
   * clear. Its classes are the last ones the server saved.
   */
  problem?: CalendarRefreshProblem
}
