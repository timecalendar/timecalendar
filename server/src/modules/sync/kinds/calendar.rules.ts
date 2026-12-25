import type { SyncChange } from "modules/sync/engine/read-request"
import type { Outcome, SyncItem } from "modules/sync/engine/sync-item"
import type { SyncWork } from "modules/sync/engine/sync-work"
import {
  createLinks,
  endLinks,
  type KnownCalendar,
  loadCalendarsByToken,
  loadLinkedCalendars,
} from "modules/sync/calendars/calendar-links"
import {
  type CalendarFields,
  calendarKind,
} from "modules/sync/kinds/calendar.model"
import {
  color,
  orNull,
  text,
  trueOrFalse,
} from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"

const { kind } = calendarKind

/**
 * The token that a change carries proves that the student has the calendar. It
 * is read for a creation, and for a subscription without a calendar.
 */
const loadCalendarsToLink = async (
  work: SyncWork,
  changes: readonly SyncChange[],
  linked: ReadonlyMap<string, KnownCalendar>,
) => {
  const tokens = changes
    .filter(({ record }) => !work.find(kind, record)?.deletedAt)
    .filter(({ isDeletion, record }) => !isDeletion && !linked.has(record))
    .flatMap(({ link }) => link ?? [])
  if (tokens.length === 0) return new Map<string, KnownCalendar>()
  // Also those whose calendar is gone: they count for the limit.
  await work.loadWhere(`"kind" = $2 AND "deletedAt" IS NULL`, [kind])
  return loadCalendarsByToken(work.manager, work.accountId, tokens, {
    forLink: true,
  })
}

/**
 * The subscription of a student to a calendar of the server, which other people
 * may have too: see D05 of docs/projects/cloud-sync. Nothing here changes or
 * deletes the calendar itself.
 */
export const calendarRules: KindRules<CalendarFields> = {
  kind: calendarKind,
  fields: {
    name: text(SYNC_LIMITS.texts.calendar.name),
    visible: trueOrFalse,
    color: orNull(color),
  },
  open: async (work, changes) => {
    const { manager, accountId, now } = work
    /** By subscription: the saved ones, then those this request adds. */
    const linked = await loadLinkedCalendars(manager, accountId)
    const byToken = await loadCalendarsToLink(work, changes, linked)
    /** The version of the item that came with each link of this request. */
    const added = new Map<string, number>()

    const known = new Set(work.itemsOf(kind).map(({ recordId }) => recordId))
    const liveItems = () =>
      [...known].flatMap((id) => {
        const item = work.find(kind, id)
        return item && !item.deletedAt ? item : []
      })
    const findSame = ({ addressKey }: KnownCalendar) =>
      liveItems().find(
        ({ recordId }) => linked.get(recordId)?.addressKey === addressKey,
      )
    const link = (record: string, calendar: KnownCalendar, version: number) => {
      linked.set(record, calendar)
      known.add(record)
      added.set(record, version)
    }

    /** The one the account has stays, and the other id becomes a marker. */
    const toMerged = (
      record: string,
      { recordId: into }: SyncItem,
      older: string[],
    ): Outcome => {
      work.mark(kind, record, { mergedInto: into })
      return { status: "merged", into, ...(older.length > 0 && { older }) }
    }

    return {
      refuseCreation: ({ link: token }) => {
        if (token === null) return "incomplete"
        const calendar = byToken.get(token)
        if (!calendar) return "calendar_not_found"
        const isFull = liveItems().length >= SYNC_LIMITS.calendars
        return isFull && !findSame(calendar) ? "too_many_calendars" : null
      },

      insteadOfCreation: ({ record, link: token }, fields, { fill }) => {
        const calendar = byToken.get(token!)!
        const same = findSame(calendar)
        if (!same) {
          link(record, calendar, work.version + 1)
          return null
        }
        // `account_full`: without its marker, the id could come back.
        if (!work.hasRoomForAnItem()) return null
        return toMerged(record, same, fill(same, null, fields))
      },

      // "Add it again", on a subscription whose calendar the server no longer
      // has. In every other case the token says nothing new.
      insteadOfEdit: (
        { record, link: token },
        fields,
        present,
        { write, fill },
      ) => {
        const calendar =
          token === null || linked.has(record) ? undefined : byToken.get(token)
        if (!calendar) return null
        const same = findSame(calendar)
        if (same) return toMerged(record, same, fill(same, present, fields))

        const { reason, version: written, older } = write(present, fields)
        // As for any edit: nothing is written, the link neither.
        if (reason) return null
        // The devices must hear of the new calendar, even when no field won.
        const version = written ?? work.put(present).version
        link(record, calendar, version)
        return { status: "ok", version, ...(older.length > 0 && { older }) }
      },

      describe: ({ recordId }) => ({
        calendar: linked.get(recordId)?.shown ?? null,
      }),

      save: async (items) => {
        const removed = items.filter(({ deletedAt }) => deletedAt)
        // An item may be here for an earlier change, when the one that brought
        // its link did not fit in the answer.
        const links = items.flatMap(({ recordId, deletedAt, version }) =>
          !deletedAt && version >= (added.get(recordId) ?? Infinity)
            ? [[recordId, linked.get(recordId)!] as const]
            : [],
        )
        // First: the same calendar may be removed and added in one request.
        await endLinks(
          manager,
          accountId,
          removed.map(({ recordId }) => recordId),
          now,
        )
        await createLinks(manager, accountId, new Map(links))
      },
    }
  },
}
