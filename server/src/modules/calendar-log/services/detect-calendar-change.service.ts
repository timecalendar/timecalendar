import { Injectable } from "@nestjs/common"
import {
  EventForChangeDetection,
  findEventChanges,
} from "modules/calendar-log/models/change-detection/find-event-changes"
import { CalendarChange } from "modules/calendar-log/models/calendar-change"
import { CalendarLogMetricsService } from "modules/calendar-log/services/calendar-log-metrics.service"
import { titleWithStatus } from "modules/calendar/helpers/title-with-status"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { EntityManager } from "typeorm"

const toSlimEvent = (
  event: EventForChangeDetection,
): EventForChangeDetection => ({
  uid: event.uid,
  title: titleWithStatus(event),
  location: event.location,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
})

const toSlimChange = (
  changes: CalendarChange<EventForChangeDetection>,
): CalendarChange<EventForChangeDetection> => {
  const oldItems = new Array<EventForChangeDetection>(changes.oldItems.length)
  for (let i = 0; i < changes.oldItems.length; i++) {
    oldItems[i] = toSlimEvent(changes.oldItems[i])
  }
  const newItems = new Array<EventForChangeDetection>(changes.newItems.length)
  for (let i = 0; i < changes.newItems.length; i++) {
    newItems[i] = toSlimEvent(changes.newItems[i])
  }
  const changedItems = new Array<
    [EventForChangeDetection, EventForChangeDetection]
  >(changes.changedItems.length)
  for (let i = 0; i < changes.changedItems.length; i++) {
    const [prev, next] = changes.changedItems[i]
    changedItems[i] = [toSlimEvent(prev), toSlimEvent(next)]
  }
  return { oldItems, newItems, changedItems }
}

@Injectable()
export class DetectCalendarChangeService {
  constructor(private readonly metrics: CalendarLogMetricsService) {}

  // Takes the caller's EntityManager so the CalendarLog row commits in the same
  // transaction as the calendar content it describes (design D4).
  async detectAndLogChanges(
    manager: EntityManager,
    calendarId: string,
    oldEvents: CalendarEvent[],
    newEvents: CalendarEvent[],
  ) {
    const referenceDate = new Date()
    const changes = findEventChanges(referenceDate, oldEvents, newEvents)

    this.metrics.recordChangeRun(
      changes.oldItems.length +
        changes.newItems.length +
        changes.changedItems.length,
      this.isMajorityChanged(referenceDate, oldEvents, changes),
    )

    if (this.hasChanges(changes)) {
      await this.saveCalendarLog(manager, calendarId, changes)
    }
  }

  /** Among the upcoming classes the student had, not the ones just added. */
  private isMajorityChanged(
    referenceDate: Date,
    oldEvents: CalendarEvent[],
    changes: CalendarChange,
  ): boolean {
    const isUpcoming = (event: EventForChangeDetection) =>
      event.startsAt >= referenceDate
    const affected =
      changes.oldItems.length +
      changes.changedItems.filter(([before]) => isUpcoming(before)).length
    return affected * 2 > oldEvents.filter(isUpcoming).length
  }

  private hasChanges(changes: CalendarChange): boolean {
    return (
      changes.oldItems.length > 0 ||
      changes.newItems.length > 0 ||
      changes.changedItems.length > 0
    )
  }

  private async saveCalendarLog(
    manager: EntityManager,
    calendarId: string,
    changes: CalendarChange,
  ) {
    await manager.query(
      `INSERT INTO "calendar_log" ("calendarId", "calendarChange")
       VALUES ($1, $2::json)`,
      [calendarId, JSON.stringify(toSlimChange(changes))],
    )
  }
}
