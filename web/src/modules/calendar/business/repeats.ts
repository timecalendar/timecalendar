import {
  type DatedEvent,
  givenDates,
  intlClock,
  readRepeat,
  unsureDates,
} from "@timecalendar/client-core/events"
import type { PersonalEventRow } from "../store/workspaceRows"
import type { EventRepeat } from "../types"

// Which events of the student repeat, and with which rule.

type StoredEvent = DatedEvent & { row: PersonalEventRow }

export const toDatedEvent = (row: PersonalEventRow): StoredEvent => ({
  id: row.id,
  time: { startsAt: new Date(row.time.start), endsAt: new Date(row.time.end) },
  repeat: row.repeat,
  partOf: row.partOf,
  row,
})

/** Its dates go by the rules of a series, also for one that no series gives any more. */
export const isInSeries = ({ repeat, partOf }: PersonalEventRow) =>
  Boolean(repeat ?? partOf)

type Texts = Pick<PersonalEventRow, "title" | "location" | "description">

/** Two dates of a series that do not say the same thing have a line each in the search. */
export const hasOtherTexts = (a: Texts, b: Texts) =>
  a.title !== b.title ||
  (a.location ?? "") !== (b.location ?? "") ||
  (a.description ?? "") !== (b.description ?? "")

/**
 * The rule of each event that repeats and of each changed date, by id. An event that shows
 * once is not there, and neither is a changed date once its series does not give its day. When
 * this version cannot read the rule of that series, nobody can say, and the rule is null.
 */
export function repeatsOf(
  rows: readonly PersonalEventRow[],
): ReadonlyMap<string, EventRepeat> {
  const events = rows.filter(isInSeries).map(toDatedEvent)
  const repeats = new Map<string, EventRepeat>()
  if (events.length === 0) return repeats
  for (const { id, repeat } of events)
    if (repeat)
      repeats.set(id, {
        rule: readRepeat(repeat, intlClock),
        isOwn: false,
        isChanged: false,
      })
  const given = givenDates({ events, marks: [] }, intlClock)
  for (const id of unsureDates({ events, marks: [] }, intlClock))
    repeats.set(id, { rule: null, isOwn: true, isChanged: false })
  for (const { id, row, time } of events) {
    const date = given.get(id)
    if (!date) continue
    repeats.set(id, {
      rule: repeats.get(date.event.id)?.rule ?? null,
      isOwn: true,
      isChanged:
        hasOtherTexts(row, date.event.row) ||
        time.startsAt.getTime() !== date.startsAt.getTime() ||
        time.endsAt.getTime() !== date.endsAt.getTime(),
    })
  }
  return repeats
}
