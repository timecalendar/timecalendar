import { CalendarStatus } from "modules/calendar/models/dto/calendar-status.dto"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"

export class SyncCalendarsV1Response {
  /** The calendars that were found and whose classes were saved. */
  calendars: CalendarWithContent[]

  /** One status per distinct token, in the order of the request. */
  statuses: CalendarStatus[]
}
