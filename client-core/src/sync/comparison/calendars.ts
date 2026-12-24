import type { CalendarMatch, LocalRecord, QueueRow } from "../contract"
import { getReplaced, isOnlyHere, joinReplaced, timeOf } from "../engine/rows"
import type { InAccount, Plan } from "./plan"
import { has, keyOf } from "./values"

const CALENDAR = "calendar"
const calendarKey = (record: string) => keyOf({ kind: CALENDAR, record })

/**
 * The calendar that stays, for one the account remembers as merged (D05). It is
 * the last of the chain, null when the account never merged this one.
 */
function followMerges({ deleted }: InAccount, record: string): string | null {
  const passed = new Set<string>()
  let last = record
  for (;;) {
    const next = deleted.get(calendarKey(last))?.mergedInto
    if (next === undefined || passed.has(next)) break
    passed.add(next)
    last = next
  }
  return last === record ? null : last
}

/**
 * The account holds the calendar `old` under another id. This device follows,
 * with what it edited and never sent. The creation is finished: it is never sent
 * again. A deletion of the old id goes no further.
 */
function moveInto(
  plan: Plan,
  account: InAccount,
  old: LocalRecord,
  to: string,
) {
  const rows = plan.rowsOf(keyOf(old))
  const key = calendarKey(to)
  const inAccount = account.live.get(key)?.fields
  const here = plan.records.get(key)
  const fields = { ...here?.fields }
  plan.moveCalendar(old, to)
  // The student deleted one of the two and still sees the other: it stays.
  if (!here) removeRows(plan, key, ({ action }) => action === "delete")

  const creations = plan.creationsOf(old)
  for (const [name, value] of Object.entries(old.fields)) {
    const edits = rows.filter(
      (row) => row.action === "set" && row.fields[0] === name,
    )
    const waiting = plan.rowsOf(key).filter((row) => row.fields.includes(name))
    const isHeldHere = waiting.length > 0
    // The student changed both calendars: the later change stays.
    const isLast = edits.some(
      (row) =>
        row.refused.length === 0 &&
        waiting.every((one) => timeOf(one) < timeOf(row)),
    )
    const hasValue = has(inAccount, name) || has(fields, name)
    if (!hasValue || isLast) {
      fields[name] = value
      // A creation or a repair has other fields too, and reads this new value.
      const replaced = waiting.filter(
        (row) => row.action === "set" && row.at !== null && isOnlyHere(row),
      )
      removeRows(plan, key, (row) => replaced.includes(row))
      const seen = [...creations.map(({ id }) => [id]), getReplaced(replaced)]
      for (const row of edits) readdress(plan, row, to, seen)
      continue
    }
    const isLeftToRow = isHeldHere || !has(inAccount, name)
    const kept = (isLeftToRow ? fields : inAccount)?.[name] ?? null
    const names = { ...fields, ...inAccount }
    plan.addDifference({ kind: CALENDAR, record: to }, name, value, kept, names)
  }
  plan.put({ ...(here ?? old), record: to, fields })
}

/**
 * The finished creation may have filled the field, and an edit replaced here may
 * have been sent: this edit has seen them.
 */
const readdress = (
  plan: Plan,
  row: QueueRow,
  to: string,
  seen: readonly (readonly string[])[],
) => plan.readdress(row, to, joinReplaced([...seen, row.replaces]))

function removeRows(
  plan: Plan,
  key: string,
  isGone: (row: QueueRow) => boolean,
) {
  const rows = plan.rowsOf(key).filter((row) => !isGone(row))
  if (rows.length > 0) plan.rows.set(key, rows)
  else plan.rows.delete(key)
}

/** Follows the calendars that the account merged into another one. */
export function followMergedCalendars(plan: Plan, account: InAccount) {
  for (const item of plan.listRecords()) {
    if (item.kind !== CALENDAR) continue
    const to = followMerges(account, item.record)
    if (to === null) continue
    // The one that stayed was removed since: nothing comes back.
    if (account.deleted.has(calendarKey(to))) plan.remove(keyOf(item))
    else moveInto(plan, account, item, to)
  }
}

/**
 * Joining: a calendar of the server that the account has under another id is one
 * calendar. `matches` finds those imported twice from one school link.
 */
export function joinSameCalendars(
  plan: Plan,
  account: InAccount,
  matches: readonly CalendarMatch[],
) {
  const byToken = new Map(
    matches.map(({ token, subscription }) => [token, subscription]),
  )
  const byCalendar = new Map<string, string>()
  for (const { kind, record, calendar } of account.live.values())
    if (kind === CALENDAR && calendar) byCalendar.set(calendar.id, record)

  for (const item of plan.listRecords()) {
    if (item.kind !== CALENDAR || account.live.has(keyOf(item))) continue
    const { calendar } = item
    if (!calendar) continue
    const to = byToken.get(calendar.token) ?? byCalendar.get(calendar.id)
    if (to !== undefined && account.live.has(calendarKey(to)))
      moveInto(plan, account, item, to)
  }
}
