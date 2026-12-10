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

function itemSearchText(item: ActivityItem): string[] {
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
  return sections.flatMap((section) => {
    const data = section.data.filter(
      (item) =>
        (filter === "all" || item.kind === filter) &&
        (needle.length === 0 ||
          itemSearchText(item).some((text) =>
            text.toLocaleLowerCase().includes(needle),
          )),
    )
    return data.length === 0 ? [] : [{ ...section, data }]
  })
}
