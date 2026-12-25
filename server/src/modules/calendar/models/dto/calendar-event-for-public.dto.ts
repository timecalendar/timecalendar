import { OmitType } from "@nestjs/swagger"
import { IsString } from "class-validator"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"

export class CalendarEventForPublic extends OmitType(CalendarEvent, [
  "source",
]) {
  @IsString()
  color: string

  @IsString()
  groupColor: string
}
