import type { ActivityLog } from "@/features/activity/data"

type CalendarLogEvent = ActivityLog["change"]["newItems"][number]
type CalendarChangedItem = ActivityLog["change"]["changedItems"][number]

interface ActivityItemBase {
  key: string
}

interface NewActivityItem extends ActivityItemBase {
  kind: "new"
  event: CalendarLogEvent
}

interface ChangedActivityItem extends ActivityItemBase {
  kind: "changed"
  change: CalendarChangedItem
}

interface CancelledActivityItem extends ActivityItemBase {
  kind: "cancelled"
  event: CalendarLogEvent
}

export type ActivityItem =
  | NewActivityItem
  | ChangedActivityItem
  | CancelledActivityItem

export interface ActivitySection {
  log: ActivityLog
  data: ActivityItem[]
}

export function buildActivitySections(logs: ActivityLog[]): ActivitySection[] {
  return [...logs]
    .sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    )
    .flatMap((log) => {
      const data: ActivityItem[] = [
        ...log.change.newItems.map((event): NewActivityItem => ({
          key: `${log.id}:new:${event.uid}`,
          kind: "new",
          event,
        })),
        ...log.change.changedItems.map((change): ChangedActivityItem => ({
          key: `${log.id}:changed:${change.newItem.uid}`,
          kind: "changed",
          change,
        })),
        ...log.change.oldItems.map((event): CancelledActivityItem => ({
          key: `${log.id}:cancelled:${event.uid}`,
          kind: "cancelled",
          event,
        })),
      ]
      return data.length === 0 ? [] : [{ log, data }]
    })
}

export type ActivityFilter = "all" | ActivityItem["kind"]

const FIELD_SEPARATOR = "\0"

const itemSearchCache = new WeakMap<ActivityItem, string>()
const sectionsSearchCache = new WeakMap<
  readonly ActivitySection[],
  readonly (readonly string[])[]
>()

function itemSearchFields(item: ActivityItem): string[] {
  if (item.kind === "changed") {
    const { previousItem, newItem } = item.change
    return [
      newItem.title,
      previousItem.title,
      newItem.location ?? "",
      previousItem.location ?? "",
    ]
  }
  return [item.event.title, item.event.location ?? ""]
}

function itemSearchBlob(item: ActivityItem): string {
  let blob = itemSearchCache.get(item)
  if (blob === undefined) {
    if (item.kind === "changed") {
      const { previousItem, newItem } = item.change
      blob =
        `${newItem.title}${FIELD_SEPARATOR}${previousItem.title}${FIELD_SEPARATOR}${newItem.location ?? ""}${FIELD_SEPARATOR}${previousItem.location ?? ""}`.toLocaleLowerCase()
    } else {
      blob =
        `${item.event.title}${FIELD_SEPARATOR}${item.event.location ?? ""}`.toLocaleLowerCase()
    }
    itemSearchCache.set(item, blob)
  }
  return blob
}

function sectionSearchBlobs(
  sections: readonly ActivitySection[],
): readonly (readonly string[])[] {
  let cached = sectionsSearchCache.get(sections)
  if (cached === undefined || cached.length !== sections.length) {
    cached = sections.map((section) => section.data.map(itemSearchBlob))
    sectionsSearchCache.set(sections, cached)
  }
  return cached
}

/**
 * Narrows the timeline to one kind of change and a search over the event's
 * title and location (old and new values of a change), dropping the groups
 * left empty.
 */
export function filterActivitySections(
  sections: readonly ActivitySection[],
  filter: ActivityFilter,
  query: string,
): ActivitySection[] {
  const needle = query.trim().toLocaleLowerCase()
  const hasQuery = needle.length > 0
  const hasSeparator = hasQuery && needle.includes(FIELD_SEPARATOR)
  const blobs =
    hasQuery && !hasSeparator ? sectionSearchBlobs(sections) : undefined

  const result: ActivitySection[] = []
  for (let s = 0; s < sections.length; s += 1) {
    const section = sections[s]!
    const items = section.data
    const sectionBlobs = blobs?.[s]
    let matched: ActivityItem[] | undefined
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!
      if (filter !== "all" && item.kind !== filter) continue
      if (hasQuery) {
        if (hasSeparator) {
          if (
            !itemSearchFields(item).some((text) =>
              text.toLocaleLowerCase().includes(needle),
            )
          )
            continue
        } else if (!sectionBlobs![i]!.includes(needle)) {
          continue
        }
      }
      if (matched === undefined) matched = [item]
      else matched.push(item)
    }
    if (matched !== undefined) result.push({ log: section.log, data: matched })
  }
  return result
}
