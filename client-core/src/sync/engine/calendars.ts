import { ACCOUNT_LIMITS, getStoredLength } from "../../limits"
import type { Fields, Json, QueueRow } from "../contract"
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
    getStoredLength(value) > ACCOUNT_LIMITS.texts.calendar.name)

/**
 * The student changed this field of both calendars: the later change stays, but
 * for one that the account does not take. `others` are the rows of the calendar
 * that stays, which read `present`. A repair was typed by nobody: it only fills
 * what is missing, and gives way to an edit (D02).
 */
const isTaken = (
  edit: Typed,
  others: readonly QueueRow[],
  present: Json | undefined,
): boolean => {
  if (edit.row.at === null) return present === undefined && others.length === 0
  return others.every((row) => {
    if (row.at === null) return true
    const isOtherLost = isLost({ row, value: present })
    return isLost(edit) === isOtherLost
      ? timeOf(row) < timeOf(edit.row)
      : isOtherLost
  })
}

/**
 * What still waits once a newer value of `name` does. A creation stays, and
 * reads the new value. A repair may have other fields: it stays for those.
 */
const withoutField = (row: QueueRow, name: string): QueueRow[] => {
  if (row.action !== "set" || !isOnlyHere(row) || !row.fields.includes(name))
    return [row]
  const fields = row.fields.filter((one) => one !== name)
  return fields.length > 0 ? [{ ...row, fields }] : []
}

/** What this device holds of the calendar that stays: its values and its rows. */
type Kept = { readonly fields: Fields; readonly rows: readonly QueueRow[] }

/**
 * What waits for the calendar `from`, on the calendar `into` that stays. An edit
 * takes the place of the ones that wait there for its field, and names those that
 * it comes after. It has also seen the finished creation, which may have filled
 * the field.
 */
export function moveEdits(
  from: Kept & { readonly finished: readonly QueueRow[] },
  into: string,
  kept: Kept,
): Kept & { readonly moved: ReadonlySet<string> } {
  const moved = new Set<string>()
  let { fields, rows } = kept
  for (const row of from.rows)
    for (const name of row.fields) {
      const value = from.fields[name]
      if (value === undefined) continue
      const others = rows.filter((one) => one.fields.includes(name))
      if (!isTaken({ row, value }, others, fields[name])) continue
      const seen = others.filter(
        (one) =>
          one.action === "set" &&
          one.at !== null &&
          isOnlyHere(one) &&
          timeOf(one) <= timeOf(row),
      )
      const change = row.fields.length === 1 ? row.id : `${row.id} ${name}`
      moved.add(name)
      fields = { ...fields, [name]: value }
      rows = [
        ...rows.flatMap((one) => withoutField(one, name)),
        {
          ...row,
          record: into,
          // Every copy of this device gives it the same id.
          id: getDerivedId("moved", change, into),
          fields: [name],
          seen: row.at === null ? 0 : row.seen,
          refused: isRefusedWithCalendar(row) ? [] : row.refused,
          replaces:
            row.at === null
              ? []
              : joinReplaced([
                  ...from.finished.map(({ id }) => [id]),
                  getReplaced(seen),
                  row.replaces,
                ]),
        },
      ]
    }
  return { fields, rows, moved }
}

/**
 * This calendar is already in the account, under the id `into` (D05). Its
 * creation is finished. What the student changed since goes to the calendar
 * that stays, with the values, because the queue holds names only. A deletion
 * stays about the calendar that was deleted.
 */
export function mergeCalendar(
  { draft, newId, comes }: Context,
  from: string,
  into: string,
): void {
  const ref = calendarRef(into)
  const isUnknown = !draft.record(ref) && !comes.has(keyOf(ref))
  const present = draft.record(ref)?.fields ?? {}
  const rows = draft
    .rowsOf(calendarRef(from))
    .filter(({ action }) => action !== "delete")
  const values = draft.record(calendarRef(from))?.fields ?? {}
  draft.moveCalendar(from, into)
  draft.unqueue(rows)
  // The student removed the one that stays: nothing brings it back.
  if (draft.rowsOf(ref).some(isDeleting)) return draft.remove(ref)

  const waiting = draft.rowsOf(ref)
  const kept = moveEdits(
    {
      fields: values,
      rows: rows.filter((row) => row.action === "set" && isOnlyHere(row)),
      finished: rows.filter(({ action }) => action === "create"),
    },
    into,
    { fields: present, rows: waiting },
  )
  draft.unqueue(waiting.filter((row) => !kept.rows.includes(row)))
  for (const row of kept.rows) draft.enqueue(row)
  if (kept.moved.size > 0) draft.putFields(ref, kept.fields)
  // This device lost the one that stays, or has not read it yet. The values here
  // are those of the copy: sent as repairs, they replace nothing, and the answer
  // brings those of the account.
  if (!isUnknown || !draft.record(ref)) return
  for (const name of Object.keys(values))
    if (!kept.rows.some(({ fields }) => fields.includes(name)))
      draft.enqueue({
        ...ref,
        id: newId(),
        action: "set",
        fields: [name],
        at: null,
        seen: 0,
        replaces: [],
        accepted: null,
        refused: [],
      })
}
