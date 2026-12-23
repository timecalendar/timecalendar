import { addDays } from "date-fns"
import { EventForChangeDetection } from "modules/calendar-log/models/change-detection/find-event-changes"
import { CalendarChangeItem } from "modules/notifier/models/notifier"

// calendarChange comes out of a json column: dates arrive as ISO strings.
type SerializedEvent = Omit<EventForChangeDetection, "startsAt" | "endsAt"> & {
  startsAt: string | Date
  endsAt: string | Date
}

export interface SerializedCalendarChange {
  oldItems: SerializedEvent[]
  newItems: SerializedEvent[]
  changedItems: [SerializedEvent, SerializedEvent][]
}

const reviveEvent = (event: SerializedEvent): EventForChangeDetection => ({
  uid: event.uid,
  title: event.title,
  location: event.location,
  startsAt:
    event.startsAt instanceof Date ? event.startsAt : new Date(event.startsAt),
  endsAt: event.endsAt instanceof Date ? event.endsAt : new Date(event.endsAt),
})

// Changes must be passed oldest-first: when several logs touch the same event
// uid, the latest change wins (a user only cares about the final state).
export const mergeCalendarChanges = (
  changes: SerializedCalendarChange[],
): CalendarChangeItem[] => {
  // Store raw winning entries first so overwritten intermediate events avoid
  // unnecessary Date allocation & object cloning.
  const winners = new Map<
    string,
    { type: "new" | "cancel" | "edit"; raw: SerializedEvent }
  >()
  for (let c = 0; c < changes.length; c++) {
    const { newItems, oldItems, changedItems } = changes[c]
    for (let i = 0; i < newItems.length; i++) {
      const raw = newItems[i]
      winners.set(raw.uid, { type: "new", raw })
    }
    for (let i = 0; i < oldItems.length; i++) {
      const raw = oldItems[i]
      winners.set(raw.uid, { type: "cancel", raw })
    }
    for (let i = 0; i < changedItems.length; i++) {
      const raw = changedItems[i][1]
      winners.set(raw.uid, { type: "edit", raw })
    }
  }

  const out = new Array<CalendarChangeItem>(winners.size)
  let k = 0
  for (const entry of winners.values()) {
    out[k++] = { type: entry.type, event: reviveEvent(entry.raw) }
  }
  return out
}

export const filterByDaysAhead = (
  items: CalendarChangeItem[],
  nbDaysAhead: number,
  now: Date,
): CalendarChangeItem[] => {
  const horizonMs = addDays(now, nbDaysAhead).getTime()
  const out: CalendarChangeItem[] = []
  for (let i = 0; i < items.length; i++) {
    if (items[i].event.startsAt.getTime() <= horizonMs) {
      out.push(items[i])
    }
  }
  return out
}
