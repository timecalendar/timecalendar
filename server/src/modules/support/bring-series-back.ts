import type { SyncItem } from "modules/sync/engine/sync-item"
import type { SyncWork } from "modules/sync/engine/sync-work"
import { dateMarkKind } from "modules/sync/kinds/date-mark.model"
import type { SyncRepository } from "modules/sync/repositories/sync.repository"
import type { DeletedItem } from "modules/support/deleted-items"
import {
  markedDate,
  nameOfDate,
  placeInSeries,
  replacedDate,
  shownDay,
} from "modules/support/series"

const familiesOf = (items: Iterable<SyncItem>): Set<string> =>
  new Set(
    [...items].flatMap((item) => {
      const place = placeInSeries(item)
      return place?.repeats ? [place.family] : []
    }),
  )

/**
 * What else is deleted of the series that come back: their changed dates, and their
 * other parts, by the day that the student saw. Without a later part, the one before
 * it may go on.
 */
export const findRestOfSeries = (
  chosen: ReadonlySet<DeletedItem>,
  deleted: readonly DeletedItem[],
): DeletedItem[] => {
  const families = familiesOf(chosen)
  return deleted
    .flatMap((item) => {
      const place = placeInSeries(item)
      return place && families.has(place.family) && !chosen.has(item)
        ? [{ item, day: shownDay(item) ?? "" }]
        : []
    })
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(({ item }) => item)
}

/**
 * How many dates of these series stay hidden: those with a mark, and with no event
 * instead of them. The marks are never deleted, so nothing has to bring them back.
 */
export const countHiddenDates = async (
  store: SyncRepository,
  accountId: string,
  items: readonly DeletedItem[],
): Promise<number> => {
  const families = [...familiesOf(items)]
  if (families.length === 0) return 0
  const live = await store.loadItemsWhere(
    store.manager,
    accountId,
    `"deletedAt" IS NULL AND ("fields" #>> '{date,event}' = ANY($2)
       OR "fields" #>> '{partOf,event}' = ANY($2))`,
    [families],
  )
  const replaced = new Set(
    [...live, ...items].flatMap((item) => {
      const date = replacedDate(item)
      return date ? [nameOfDate(date)] : []
    }),
  )
  return live.filter((item) => {
    const date = markedDate(item)
    return (
      date && item.fields.hidden === true && !replaced.has(nameOfDate(date))
    )
  }).length
}

/**
 * A device that brings a changed date back hides the date of the series again. The
 * event already does it alone. The mark is for an old app, which deletes the event only.
 */
export const hideReplacedDates = async (
  work: SyncWork,
  items: readonly DeletedItem[],
) => {
  const dates = items.flatMap((item) => replacedDate(item) ?? [])
  if (dates.length === 0) return
  const { kind } = dateMarkKind
  await work.loadWhere(
    `"kind" = $2 AND "deletedAt" IS NULL AND "fields" #>> '{date,event}' = ANY($3)`,
    [kind, dates.map(({ event }) => event)],
  )
  const names = new Set(dates.map(nameOfDate))
  for (const mark of work.itemsOf(kind)) {
    const date = markedDate(mark)
    if (!date || !names.has(nameOfDate(date)) || mark.fields.hidden === true)
      continue
    const before = mark.fieldVersions.hidden?.typed ?? 0
    work.put({
      ...mark,
      fields: { ...mark.fields, hidden: true },
      fieldVersions: {
        ...mark.fieldVersions,
        hidden: {
          version: work.version + 1,
          typed: Math.max(work.now.getTime(), before + 1),
        },
      },
    })
  }
}
