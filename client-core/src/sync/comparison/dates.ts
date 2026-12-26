import { markReader } from "../../events/dates"
import { readDateOf } from "../../events/families"
import { intlClock } from "../../events/zones"
import type {
  DateDifference,
  DateState,
  Fields,
  LocalRecord,
} from "../contract"
import { toDatedEvents } from "./families"
import { isObject } from "./values"

type Items = readonly Pick<LocalRecord, "kind" | "record" | "fields">[]

/** Before the joining, once a date has the same name on both sides. */
export type Sides = { readonly onDevice: Items; readonly inAccount: Items }

const openMarks = (items: Items) =>
  markReader({ events: toDatedEvents(items), marks: [] }, intlClock)

/** The hidden date of a mark can also be an event of its own: the student changed it. */
const getState = (isHidden: boolean, isReplaced: boolean): DateState =>
  isReplaced ? "changed" : isHidden ? "removed" : "shown"

/** The marks differ, so both can only have the state of a date that they changed. */
function getQuestion(here: DateState, there: DateState) {
  if (here === "shown") return there === "shown" ? null : there
  return there === "shown" || there === here ? here : null
}

type Mark = {
  readonly fields: Fields
  readonly onDevice: unknown
  readonly inAccount: unknown
}

/**
 * What to say of a mark that differs: each side with its own events, and the title and
 * the day that the student finds after the joining.
 */
export function dateDifferences(sides: Sides, after: Items) {
  const onDevice = openMarks(sides.onDevice)
  const inAccount = openMarks(sides.inAccount)
  const joined = openMarks(after)
  return (mark: Mark): { name: string | null; date: DateDifference } => {
    const value = mark.fields["date"]
    const name = readDateOf(isObject(value) ? value : null)
    const isReplaced = (read: typeof joined) =>
      name !== null && read(name).isReplaced
    const here = getState(mark.onDevice === true, isReplaced(onDevice))
    const there = getState(mark.inAccount === true, isReplaced(inAccount))
    const marked = name && joined(name)
    const title = marked?.event?.title ?? ""
    return {
      // A blank one names nothing.
      name: title.trim() === "" ? null : title,
      date: {
        startsAt: marked?.date?.startsAt.toISOString() ?? null,
        question: getQuestion(here, there),
        onDevice: here,
        inAccount: there,
      },
    }
  }
}
