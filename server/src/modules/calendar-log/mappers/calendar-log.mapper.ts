import { Injectable } from "@nestjs/common"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { CalendarLogGet } from "modules/calendar-log/models/dto/calendar-log-get.dto"
import { CalendarLogV1 } from "modules/calendar-log/models/dto/calendar-log-v1.dto"
import { CalendarChangeGet } from "modules/calendar-log/models/dto/calendar-change-get.dto"
import { CalendarLogEventGet } from "modules/calendar-log/models/dto/calendar-log-event-get.dto"
import { CalendarChangedItem } from "modules/calendar-log/models/dto/calendar-changed-item.dto"
import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import { EventForChangeDetection } from "modules/calendar-log/models/change-detection/find-event-changes"

const mapCalendarEvent = (
  event: EventForChangeDetection,
): CalendarLogEventGet => ({
  uid: event.uid,
  title: event.title,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  location: event.location,
})

const mapCalendarChange = (change: CalendarChange): CalendarChangeGet => {
  const oldLen = change.oldItems.length
  const oldItems = new Array<CalendarLogEventGet>(oldLen)
  for (let i = 0; i < oldLen; i++) {
    oldItems[i] = mapCalendarEvent(change.oldItems[i])
  }

  const newLen = change.newItems.length
  const newItems = new Array<CalendarLogEventGet>(newLen)
  for (let i = 0; i < newLen; i++) {
    newItems[i] = mapCalendarEvent(change.newItems[i])
  }

  const changedLen = change.changedItems.length
  const changedItems = new Array<CalendarChangedItem>(changedLen)
  for (let i = 0; i < changedLen; i++) {
    const [oldEv, newEv] = change.changedItems[i]
    changedItems[i] = {
      previousItem: mapCalendarEvent(oldEv),
      newItem: mapCalendarEvent(newEv),
    }
  }

  return { oldItems, newItems, changedItems }
}

@Injectable()
export class CalendarLogMapper {
  toCalendarLogGet(entity: CalendarLog): CalendarLogGet {
    return {
      id: entity.id,
      calendarId: entity.calendar.id,
      calendarToken: entity.calendar.token,
      calendarName: entity.calendar.name,
      calendarChange: mapCalendarChange(entity.calendarChange),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    }
  }

  /**
   * The v1 shape. `calendarToken` is never assigned — not assigned-then-deleted,
   * which would leave the token on an in-memory object for any future
   * refactor, log line, or serializer to surface.
   */
  toCalendarLogV1(entity: CalendarLog): CalendarLogV1 {
    return {
      id: entity.id,
      calendarId: entity.calendar.id,
      calendarName: entity.calendar.name,
      calendarChange: mapCalendarChange(entity.calendarChange),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    }
  }
}
