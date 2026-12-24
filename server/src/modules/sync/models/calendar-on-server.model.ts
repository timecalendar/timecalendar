import { ApiPropertyOptional, OmitType } from "@nestjs/swagger"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"

/**
 * `CalendarForPublic`, where the school may also be null. That one leaves the
 * school out instead: the installed Flutter app fails on a null there.
 */
export class CalendarOnServer extends OmitType(CalendarForPublic, [
  "schoolId",
] as const) {
  @ApiPropertyOptional({ type: String, nullable: true })
  schoolId?: string | null
}
