import type { Fields, QueueRow } from "../contract"
import type { Draft } from "./draft"
import { getDerivedId } from "./derivedIds"
import {
  getReplaced,
  isDeleting,
  isOnlyHere,
  joinReplaced,
  keyOf,
} from "./rows"

type Context = {
  readonly draft: Draft
  readonly newId: () => string
  /** The live items of the page, by key. */
  readonly comes: ReadonlySet<string>
}

/** A repair has no time: it is before everything that a student typed. */
const timeOf = ({ at }: QueueRow): number => (at === null ? 0 : Date.parse(at))

const calendarRef = (record: string) => ({ kind: "calendar", record })

/**
 * This calendar is already in the account, under the id `into` (D05). Its
 * creation is finished. What the student changed since goes to the calendar
 * that stays, with the values, because the queue holds names only. Each of these
 * edits names the creation, whose own value may have filled the same field. A
 * deletion stays about the calendar that was deleted.
 */
export function mergeCalendar(
  { draft, newId, comes }: Context,
  from: string,
  into: string,
): void {
  const ref = calendarRef(into)
  const isUnknown = !draft.record(ref) && !comes.has(keyOf(ref))
  const rows = draft.rowsOf(calendarRef(from))
  const values = draft.record(calendarRef(from))?.fields ?? {}
  const finished = rows.filter(({ action }) => action === "create")
  draft.moveCalendar(from, into)
  // The student removed the one that stays: nothing brings it back.
  const isRemoved = draft.rowsOf(ref).some(isDeleting)
  if (isRemoved) draft.remove(ref)

  const move = (row: QueueRow, field: string, value: Fields[string]) => {
    const waiting = draft
      .rowsOf(ref)
      .filter((one) => isOnlyHere(one) && one.fields.includes(field))
    // The student changed both calendars: the later change stays.
    if (waiting.some((one) => timeOf(one) >= timeOf(row))) return
    // A creation or a repair has other fields too, and reads this new value.
    const replaced = waiting.filter(
      ({ action, at }) => action === "set" && at !== null,
    )
    draft.unqueue(replaced)
    draft.putFields(ref, { [field]: value })
    draft.enqueue({
      ...row,
      record: into,
      id: getDerivedId("moved", row.id, into),
      replaces: joinReplaced([
        finished.map(({ id }) => id),
        getReplaced(replaced),
      ]),
    })
  }
  for (const row of rows) {
    if (row.action === "delete") continue
    draft.unqueue([row])
    const [field = ""] = row.fields
    const value = values[field]
    if (isRemoved || row.action !== "set" || !isOnlyHere(row)) continue
    if (value !== undefined) move(row, field, value)
  }
  // This device lost the one that stays, or has not read it yet. The values here
  // are those of the copy: sent as a repair, they replace nothing, and the
  // answer brings those of the account.
  if (isUnknown && draft.record(ref))
    draft.enqueue({
      ...ref,
      id: newId(),
      action: "set",
      fields: Object.keys(values),
      at: null,
      seen: 0,
      replaces: [],
      accepted: null,
      refused: [],
    })
}
