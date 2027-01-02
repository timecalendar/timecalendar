import { Type } from "class-transformer"
import { IsArray, ValidateNested } from "class-validator"
import { CalendarLogEventGet } from "./calendar-log-event-get.dto"
import { CalendarChangedItem } from "./calendar-changed-item.dto"

export class CalendarChangeGet {
  @Type(() => CalendarLogEventGet)
  @IsArray()
  @ValidateNested({ each: true })
  oldItems: CalendarLogEventGet[]

  @Type(() => CalendarLogEventGet)
  @IsArray()
  @ValidateNested({ each: true })
  newItems: CalendarLogEventGet[]

  @Type(() => CalendarChangedItem)
  @IsArray()
  @ValidateNested({ each: true })
  changedItems: CalendarChangedItem[]
}
