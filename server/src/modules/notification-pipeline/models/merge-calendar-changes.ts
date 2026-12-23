import { addDays } from "date-fns"
import { eventComparisonKey } from "modules/calendar-log/models/change-detection/event-comparison-utils"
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

const contentOf = (event: EventForChangeDetection) =>
  eventComparisonKey(event, true)

/** What one log says of one class, or several logs from first to last. */
interface Story {
  first: EventForChangeDetection
  /** The class as last seen, also when it is gone. */
  last: EventForChangeDetection
  /** The class was not there before. */
  isNew: boolean
  isGone: boolean
}

const storiesOfOne = (change: SerializedCalendarChange): Story[] => [
  ...change.newItems.map((raw) => {
    const event = reviveEvent(raw)
    return { first: event, last: event, isNew: true, isGone: false }
  }),
  ...change.oldItems.map((raw) => {
    const event = reviveEvent(raw)
    return { first: event, last: event, isNew: false, isGone: true }
  }),
  ...change.changedItems.map(([before, after]) => ({
    first: reviveEvent(before),
    last: reviveEvent(after),
    isNew: false,
    isGone: false,
  })),
]

/**
 * The stories that the next log can continue, by how they ended. A change
 * continues the class it starts from. An addition continues the class that was
 * removed with the same content: it came back.
 */
class OpenStories {
  private readonly byEnd = new Map<string, Story[]>()

  add(story: Story) {
    const end = this.keyOf(story.isGone, story.last)
    const stories = this.byEnd.get(end)
    if (stories) stories.push(story)
    else this.byEnd.set(end, [story])
  }

  takeBefore(next: Story, sameUidOnly: boolean): Story | undefined {
    const stories = this.byEnd.get(this.keyOf(next.isNew, next.first))
    if (!stories?.length) return undefined
    const index = stories.findIndex(({ last }) => last.uid === next.first.uid)
    if (index === -1 && sameUidOnly) return undefined
    return stories.splice(Math.max(index, 0), 1)[0]
  }

  private keyOf(isAbsent: boolean, event: EventForChangeDetection) {
    return `${isAbsent}|${contentOf(event)}`
  }
}

const storiesOf = (changes: SerializedCalendarChange[]): Story[] => {
  const stories: Story[] = []
  const open = new OpenStories()

  for (const change of changes) {
    const nexts = storiesOfOne(change)
    const continued = new Map<Story, Story>()
    // Among identical classes, the one that kept its uid first.
    for (const sameUidOnly of [true, false]) {
      for (const next of nexts) {
        if (continued.has(next)) continue
        const story = open.takeBefore(next, sameUidOnly)
        if (story) continued.set(next, story)
      }
    }

    // Opened again only now: two changes of one log are about two classes.
    for (const next of nexts) {
      const story = continued.get(next)
      if (story) {
        story.last = next.last
        story.isGone = next.isGone
      } else {
        stories.push(next)
      }
      open.add(story ?? next)
    }
  }

  return stories
}

/**
 * Merges the changes of ONE calendar, passed oldest first, into what the
 * student has to know. Changes of the same class become one, or none when the
 * class ends as it started. A uid is not enough to tell that two changes are
 * about the same class, since a school can give it to another one: the second
 * change must start from the content where the first one ended.
 */
export const mergeCalendarChanges = (
  changes: SerializedCalendarChange[],
): CalendarChangeItem[] => {
  const items: CalendarChangeItem[] = []
  for (const { first, last, isNew, isGone } of storiesOf(changes)) {
    if (isNew && isGone) continue
    // The student never heard of the steps in between.
    if (isGone) items.push({ type: "cancel", event: first })
    else if (isNew) items.push({ type: "new", event: last })
    else if (contentOf(first) !== contentOf(last)) {
      items.push({ type: "edit", event: last })
    }
  }
  return withoutReturns(items)
}

/** A class cancelled and added again with the same content is still there. */
const withoutReturns = (items: CalendarChangeItem[]): CalendarChangeItem[] => {
  const cancelled = new Map<string, CalendarChangeItem[]>()
  for (const item of items) {
    if (item.type !== "cancel") continue
    const key = contentOf(item.event)
    cancelled.set(key, [...(cancelled.get(key) ?? []), item])
  }

  const dropped = new Set<CalendarChangeItem>()
  for (const item of items) {
    if (item.type !== "new") continue
    const cancellation = cancelled.get(contentOf(item.event))?.pop()
    if (cancellation) dropped.add(item).add(cancellation)
  }
  return items.filter((item) => !dropped.has(item))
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
