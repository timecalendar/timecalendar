import type { SyncChange } from "modules/sync/engine/read-request"
import type { Outcome, SyncItem } from "modules/sync/engine/sync-item"
import type { SyncWork } from "modules/sync/engine/sync-work"
import {
  createLinks,
  endLinks,
  findStoppedCalendars,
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

/** The token that a change carries proves that the student has the calendar. */
const loadCalendarsToLink = async (
  work: SyncWork,
  changes: readonly SyncChange[],
) => {
  const tokens = changes
    .filter(
      ({ isDeletion, record }) =>
        !isDeletion && !work.find(kind, record)?.deletedAt,
    )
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
    /** By subscription, before this request. */
    const saved = await loadLinkedCalendars(manager, accountId)
    /** The same, then those this request adds. */
    const linked = new Map(saved)
    const byToken = await loadCalendarsToLink(work, changes)
    const stopped =
      byToken.size === 0
        ? new Set<string>()
        : await findStoppedCalendars(
            manager,
            [...saved.values(), ...byToken.values()].map(
              ({ shown }) => shown.id,
            ),
          )
    /**
     * A calendar that still works is never replaced: the token may be an old one, sent
     * late by another device. Nor by one that stopped too.
     */
    const takesPlaceOf = (current: KnownCalendar, calendar: KnownCalendar) =>
      stopped.has(current.shown.id) && !stopped.has(calendar.shown.id)
    /**
     * The links of this request by subscription, the newest first, with the version of
     * the item that came with each. A link can replace one of the same request.
     */
    const added = new Map<
      string,
      { version: number; calendar: KnownCalendar }[]
    >()
    /** The last one to come with this version of the item, or an earlier one. */
    const addedAt = ({ recordId, version }: SyncItem) =>
      added.get(recordId)?.find((one) => one.version <= version)?.calendar

    const known = new Set(work.itemsOf(kind).map(({ recordId }) => recordId))
    const liveItems = () =>
      [...known].flatMap((id) => {
        const item = work.find(kind, id)
        return item && !item.deletedAt ? item : []
      })
    /** `except`: a stopped calendar can be replaced by one with its own address. */
    const findSame = ({ addressKey }: KnownCalendar, except?: string) =>
      liveItems().find(
        ({ recordId }) =>
          recordId !== except &&
          linked.get(recordId)?.addressKey === addressKey,
      )
    const link = (record: string, calendar: KnownCalendar, version: number) => {
      linked.set(record, calendar)
      known.add(record)
      added.set(record, [{ version, calendar }, ...(added.get(record) ?? [])])
    }

    /**
     * The one the account has stays, and the other id becomes a marker. When it stopped,
     * it takes the calendar that works.
     */
    const toMerged = (
      record: string,
      { recordId: into }: SyncItem,
      calendar: KnownCalendar,
      older: string[],
    ): Outcome => {
      const current = linked.get(into)
      if (current && takesPlaceOf(current, calendar))
        link(into, calendar, work.put(work.find(kind, into)!).version)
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
        return toMerged(record, same, calendar, fill(same, null, fields))
      },

      // "Add it again" on a subscription whose calendar the server no longer has,
      // or a new link for one that stopped. In every other case the token says
      // nothing new.
      insteadOfEdit: (
        { record, link: token },
        fields,
        present,
        { write, fill },
      ) => {
        const calendar = token === null ? undefined : byToken.get(token)
        if (!calendar) return null
        const current = linked.get(record)
        if (current && !takesPlaceOf(current, calendar)) return null
        const same = findSame(calendar, record)
        if (same)
          return toMerged(record, same, calendar, fill(same, present, fields))

        const { reason, version: written, older } = write(present, fields)
        // As for any edit: nothing is written, the link neither.
        if (reason) return null
        // The devices must hear of the new calendar, even when no field won.
        const version = written ?? work.put(present).version
        link(record, calendar, version)
        return { status: "ok", version, ...(older.length > 0 && { older }) }
      },

      // An item may be described before its new link, when that one did not fit in
      // the answer.
      describe: (item) => {
        const calendar = addedAt(item) ?? saved.get(item.recordId)
        return { calendar: calendar?.shown ?? null }
      },

      save: async (items) => {
        const removed = items.filter(({ deletedAt }) => deletedAt)
        // An item may be here for an earlier change, when the one that brought
        // its link did not fit in the answer.
        const links = items.flatMap((item) => {
          const calendar = item.deletedAt ? undefined : addedAt(item)
          return calendar ? [[item.recordId, calendar] as const] : []
        })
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
