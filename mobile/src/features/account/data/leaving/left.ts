import type { RecordRef, SignOutList } from "@timecalendar/client-core/sync"

import type { SignOutChoice } from "./sign-out"

const toKey = ({ kind, record }: RecordRef) => `${kind} ${record}`

const toKeys = (...lists: readonly (readonly RecordRef[])[]) =>
  new Set(lists.flat().map(toKey))

/**
 * How many items this choice leaves out of the account. "keep" ends no text thrown
 * away: the phone still offers it.
 */
export const countLeft = (
  choice: SignOutChoice,
  { count, waiting, refused }: SignOutList,
): number => (choice === "keep" ? toKeys(waiting, refused).size : count)

/**
 * Whether `now` has an item that the student was not told of. The revision cannot
 * say it: a refresh of the timetable changes it too.
 */
export function hasUnshown(now: SignOutList, shown: SignOutList): boolean {
  const told = toKeys(shown.waiting, shown.refused, shown.offered)
  return [...toKeys(now.waiting, now.refused, now.offered)].some(
    (key) => !told.has(key),
  )
}

/** One row for each item: a refused one is in the list of the refused already. */
export const getOfferedOnly = ({ refused, offered }: SignOutList) => {
  const listed = toKeys(refused)
  return offered.filter((offer) => !listed.has(toKey(offer)))
}
