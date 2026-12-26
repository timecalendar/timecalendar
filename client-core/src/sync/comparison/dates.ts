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

/** Two known texts that are not the same. A side that knows none says nothing else. */
const differ = (
  here: string | null | undefined,
  there: string | null | undefined,
) => here != null && there != null && here !== there

type Mark = {
  readonly fields: Fields
  readonly onDevice: unknown
  readonly inAccount: unknown
}

/**
 * What to say of a mark that differs: each side with its own events, and the title and
 * the day that the student finds after the joining. Not the one of them that the two sides
 * do not agree on: one side would not know the date by it.
 */
export function dateDifferences(sides: Sides, after: Items) {
  const onDevice = openMarks(sides.onDevice)
  const inAccount = openMarks(sides.inAccount)
  const joined = openMarks(after)
  return (mark: Mark): { name: string | null; date: DateDifference } => {
    const value = mark.fields["date"]
    const name = readDateOf(isObject(value) ? value : null)
    const read = name && { here: onDevice(name), there: inAccount(name) }
    const here = getState(mark.onDevice === true, !!read?.here.isReplaced)
    const there = getState(mark.inAccount === true, !!read?.there.isReplaced)
    const marked = name && joined(name)
    const isOtherTitle = differ(
      read?.here.event?.title,
      read?.there.event?.title,
    )
    const isOtherDay = differ(read?.here.dayOnScreen, read?.there.dayOnScreen)
    const title = (!isOtherTitle && marked?.event?.title) || ""
    const date = isOtherDay ? null : marked?.date
    return {
      // A blank one names nothing.
      name: title.trim() === "" ? null : title,
      date: {
        startsAt: date?.startsAt.toISOString() ?? null,
        question: getQuestion(here, there),
        onDevice: here,
        inAccount: there,
      },
    }
  }
}
