import { ApiProperty } from "@nestjs/swagger"

export enum CalendarStatusEnum {
  /**
   * The server has this calendar. Also when its school did not answer: the
   * calendar then comes with the last classes the server read.
   */
  FOUND = "found",
  /** The server has no calendar for this token. */
  NOT_FOUND = "not_found",
}

export class CalendarStatus {
  token: string

  @ApiProperty({ enum: CalendarStatusEnum, enumName: "CalendarStatusEnum" })
  status: CalendarStatusEnum
}
