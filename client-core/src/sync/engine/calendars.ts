import { ACCOUNT_LIMITS } from "../../limits"
import type { Json, QueueRow } from "../contract"
import type { Draft } from "./draft"
import { getDerivedId } from "./derivedIds"
import {
  getReplaced,
  isDeleting,
  isOnlyHere,
  joinReplaced,
  keyOf,
  timeOf,
} from "./rows"

type Context = {
  readonly draft: Draft
  readonly newId: () => string
  /** The live items of the page, by key. */
  readonly comes: ReadonlySet<string>
}

const calendarRef = (record: string) => ({ kind: "calendar", record })

/** Refused only because the server had lost the calendar: the merge ends that. */
export const isRefusedWithCalendar = ({ refused }: QueueRow): boolean =>
  refused.length > 0 &&
  refused.every(
    ({ reason }) => reason === "incomplete" || reason === "calendar_not_found",
  )

/** An edit of a field, and the value that it reads. */
type Typed = { readonly row: QueueRow; readonly value: Json | undefined }

/**
 * Refused, or about to be: the account will never have this value. The name is
 * the only text of a calendar.
 */
const isLost = ({ row, value }: Typed): boolean =>
  (row.refused.length > 0 && !isRefusedWithCalendar(row)) ||
  (typeof value === "string" &&
    Array.from(value).length > ACCOUNT_LIMITS.texts.calendar.name)

/**
 * The student changed this field of both calendars: the later change stays, but
 * for one that the account does not take. `waiting` are the rows of the calendar
 * that stays, which read `present`. A repair was typed by nobody: it never comes
 * before a value, and never stays before an edit (D02).
 */
export const isLastEdit = (
  edit: Typed,
  waiting: readonly QueueRow[],
  present: Json | undefined,
): boolean =>
  edit.row.at !== null &&
  waiting.every((row) => {
    if (row.at === null) return true
    const isOtherLost = isLost({ row, value: present })
    return isLost(edit) === isOtherLost
      ? timeOf(row) < timeOf(edit.row)
      : isOtherLost
  })

/**
 * The same edit, for the calendar that stays. Every copy of this device gives it
 * the same id. It has seen the finished creation, which may have filled the field,
 * and the edits it replaces here. A repair has seen nothing: it only fills.
 */
export const moveRow = (
  row: QueueRow,
  into: string,
  finished: readonly QueueRow[],
  replaced: readonly QueueRow[],
): QueueRow => ({
  ...row,
  record: into,
  id: getDerivedId("moved", row.id, into),
  seen: row.at === null ? 0 : row.seen,
  refused: isRefusedWithCalendar(row) ? [] : row.refused,
  replaces: joinReplaced([
    ...finished.map(({ id }) => [id]),
    getReplaced(replaced),
    row.replaces,
  ]),
})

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
  const present = draft.record(ref)?.fields ?? {}
  const rows = draft.rowsOf(calendarRef(from))
  const values = draft.record(calendarRef(from))?.fields ?? {}
  const finished = rows.filter(({ action }) => action === "create")
  draft.moveCalendar(from, into)
  // The student removed the one that stays: nothing brings it back.
  const isRemoved = draft.rowsOf(ref).some(isDeleting)
  if (isRemoved) draft.remove(ref)

  const waitingOn = (name: string) =>
    draft
      .rowsOf(ref)
      .filter((row) => isOnlyHere(row) && row.fields.includes(name))
  for (const row of rows) {
    if (row.action === "delete") continue
    draft.unqueue([row])
    if (isRemoved || row.action !== "set" || !isOnlyHere(row)) continue
    const fields = row.fields.filter(
      (name) =>
        values[name] !== undefined &&
        (!Object.hasOwn(present, name) ||
          isLastEdit(
            { row, value: values[name] },
            waitingOn(name),
            present[name],
          )),
    )
    if (fields.length === 0) continue
    // A creation or a repair has other fields too, and reads this new value.
    const replaced = fields
      .flatMap(waitingOn)
      .filter(({ action, at }) => action === "set" && at !== null)
    draft.unqueue(replaced)
    draft.putFields(
      ref,
      Object.fromEntries(fields.map((name) => [name, values[name] ?? null])),
    )
    draft.enqueue({ ...moveRow(row, into, finished, replaced), fields })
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
