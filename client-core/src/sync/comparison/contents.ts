import type { Contents, LocalRecord } from "../contract"
import { findDatesOfSeries } from "./families"
import { hasTyped, textOf } from "./values"

type Item = Pick<LocalRecord, "kind" | "record" | "fields">

const isEvent = ({ kind }: Item) => kind === "personalEvent"

/**
 * The names and counts of the sheet. A series is one event, whatever the number of its
 * dates: neither the ones that were changed nor the marks of those removed are counted.
 * `dates` are the changed dates to leave out, when the series are not among the items.
 */
export function countContents(
  items: Iterable<Item>,
  dates?: ReadonlySet<string>,
): Contents {
  const list = [...items]
  const isInSeries = dates ?? findDatesOfSeries(list)
  const calendars: string[] = []
  const counts = { personalEvents: 0, tasks: 0, subjects: 0, classMarks: 0 }
  for (const item of list) {
    const { kind, fields } = item
    if (kind === "calendar") calendars.push(textOf(fields["name"]))
    else if (isEvent(item) && !isInSeries.has(item.record))
      counts.personalEvents += 1
    else if (kind === "task") counts.tasks += 1
    else if (kind === "subject" && hasTyped(fields)) counts.subjects += 1
    else if (kind === "classMark" && hasTyped(fields)) counts.classMarks += 1
  }
  return { calendars, ...counts }
}

/** What is added to `all`. A changed date counts when there is nothing else to say. */
export function countAdded(
  added: readonly Item[],
  all: Iterable<Item>,
): Contents {
  const counts = countContents(added, findDatesOfSeries(all))
  const { calendars, ...others } = counts
  const isNothing =
    calendars.length === 0 && Object.values(others).every((one) => one === 0)
  return isNothing
    ? { ...counts, personalEvents: added.filter(isEvent).length }
    : counts
}
