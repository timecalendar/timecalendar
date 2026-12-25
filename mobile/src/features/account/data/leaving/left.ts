import type {
  RecordRef,
  SignOutList,
  SignOutStep,
} from "@timecalendar/client-core/sync"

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

const toLeft = (choice: SignOutChoice, list: SignOutList) =>
  toKeys(list.waiting, list.refused, choice === "keep" ? [] : list.offered)

/**
 * Whether this choice leaves out an item of `now` that the student was not told of.
 * The revision cannot say it: a refresh of the timetable changes it too.
 */
function hasUnshown(
  choice: SignOutChoice,
  now: SignOutList,
  shown: SignOutList,
): boolean {
  const told = toLeft(choice, shown)
  return [...toLeft(choice, now)].some((key) => !told.has(key))
}

/** Each try fails only when the phone writes at the same moment. */
const MAX_TRIES = 3

/**
 * Something was written since the list was read: "ask" comes back only for an item that
 * the student was not told of. Null when the question is over.
 */
export async function leaveAsShown(
  choice: SignOutChoice,
  list: SignOutList,
  ask: (revision: SignOutList["revision"]) => Promise<SignOutStep | null>,
  tries = 1,
): Promise<SignOutStep | null> {
  const answer = await ask(list.revision)
  if (answer?.step !== "ask" || hasUnshown(choice, answer.list, list))
    return answer
  if (tries === MAX_TRIES) throw new Error("The phone writes at each try")
  return leaveAsShown(choice, answer.list, ask, tries + 1)
}

/** One row for each item: a refused one is in the list of the refused already. */
export const getOfferedOnly = ({ refused, offered }: SignOutList) => {
  const listed = toKeys(refused)
  return offered.filter((offer) => !listed.has(toKey(offer)))
}
