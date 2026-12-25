import type {
  AnyRecord,
  Fields,
  Json,
  LocalRecord,
  QueueRow,
} from "../contract"
import { isKnownKind } from "../contract"
import { isWaiting } from "../engine/rows"
import type { InAccount, Plan } from "./plan"
import {
  getEventOf,
  getUnknownNames,
  has,
  hasTyped,
  holdsUnknown,
  isSame,
  isTyped,
  isUnknownValue,
  isWrittenOnce,
  keyOf,
  knownFieldsOf,
  requiredFieldsOf,
} from "./values"

/** What is kept when both sides have a value and no row of the queue decides. */
export type Rule = {
  /**
   * After a restore, on a device that went further: its value is sent back. The
   * account keeps it only on a field that nobody wrote since.
   */
  readonly isValueSentBack: boolean
  /** The value of the account stays, and the student can compare. */
  readonly isDifferenceSaid: boolean
}

type LiveItem = AnyRecord & { readonly fields: Fields }

const isDeletion = ({ action }: QueueRow) => action === "delete"
const isCreation = ({ action }: QueueRow) => action === "create"
/** It waits, or was accepted above the end of this download. */
const isOwnLink = (row: QueueRow) => isCreation(row) && row.refused.length === 0
/** Each value it had was typed again since: the server takes no empty change. */
const isLinkOnly = (row: QueueRow) =>
  isCreation(row) && isWaiting(row) && row.fields.length === 0

/** A calendar only leaves with its link, which the server may have lost. */
const canBeCreated = ({ kind, calendar }: LocalRecord) =>
  kind !== "calendar" || !!calendar

/**
 * A restore may leave the creation of an earlier link beside the last one. Only
 * the last one leaves: each value of the others is an edit of its own. None stays
 * when each of them is over.
 */
function keepLastCreation(
  plan: Plan,
  key: string,
  isOver: (creation: QueueRow) => boolean = () => false,
): readonly QueueRow[] {
  const rows = plan.rowsOf(key)
  const creations = rows.filter((row) => isCreation(row) && isWaiting(row))
  const last = creations.findLast((creation) => !isOver(creation))
  const others = creations.filter((creation) => creation !== last)
  if (others.length === 0) return rows
  const left = others.reduce(
    (edits, creation) => plan.splitCreation(edits, creation),
    rows,
  )
  return last ? [last, ...left.filter((row) => row !== last)] : left
}

/**
 * The link of a calendar travels with a value, and the server takes the link even
 * when that value loses. As a value seen in no version, it always loses to the one
 * that the account has, so an old value of a backup replaces nothing. The account
 * has `visible` for every calendar, and no text can make it be refused.
 */
function sendLink(plan: Plan, here: LocalRecord, rows: readonly QueueRow[]) {
  const isRefused = getHeldFields(rows.filter((row) => row.refused.length > 0))
  const carrier = ["visible", "color", "name"].find(
    (name) => has(here.fields, name) && !isRefused.has(name),
  )
  if (carrier)
    plan.addRow({ ...plan.makeRepair(here, "create", [carrier]), seen: 0 })
}

/** The fields left to a row that waits or was refused. */
const getHeldFields = (rows: readonly QueueRow[]): ReadonlySet<string> =>
  rows.length === 0 ? NONE : new Set(rows.flatMap(({ fields }) => fields))
const NONE: ReadonlySet<string> = new Set()

/**
 * One item, on the device and in the account, field by field. Returns true when
 * the account lacked something typed.
 */
function mergeItem(
  plan: Plan,
  here: LocalRecord,
  { fields: inAccount, calendar }: LiveItem,
  rule: Rule,
): boolean {
  const { kind } = here
  const key = keyOf(here)
  plan.sendRefused(key)
  // The account has the item. A calendar that the student added again, and whose link
  // the phone cannot give now, may still leave: here it only waits for its link.
  const isOver = ({ at }: QueueRow) =>
    !canBeCreated(here) && (!!calendar || at === null)
  const waiting = keepLastCreation(plan, key, isOver)
  const rows = waiting.filter((row) => !isLinkOnly(row))
  if (plan.rowsOf(key).length > 0) plan.rows.set(key, rows)
  const held = getHeldFields(rows)
  // The account has a calendar already: a link that waited alone is over.
  const isLinkAlone = rows.length < waiting.length && !calendar && here.calendar
  // Added again here with a link: the server may still take it, or took it later.
  const taking = isLinkAlone || rows.some(isOwnLink) ? undefined : calendar
  const known = knownFieldsOf(kind)
  const taken: Record<string, Json> = {}
  let isSomethingAdded = false

  for (const [name, value] of Object.entries(inAccount)) {
    const own = here.fields[name]
    const isDecided = own === undefined || isSame(name, own, value)
    if (own !== undefined && held.has(name)) continue
    // Written once, so the account never replaces it.
    const isSentBack =
      rule.isValueSentBack && known.includes(name) && !isWrittenOnce(name)
    if (!isDecided && isSentBack) {
      plan.addRow(plan.makeRepair(here, "set", [name]))
      continue
    }
    if (!isDecided && rule.isDifferenceSaid)
      plan.addDifference(here, name, own, value, inAccount)
    if (own !== value) taken[name] = value
  }
  for (const name of [...known, ...getUnknownNames(here)]) {
    const own = here.fields[name]
    if (own === undefined || has(inAccount, name) || held.has(name)) continue
    plan.addRow(plan.makeRepair(here, "set", [name]))
    isSomethingAdded ||= isTyped(name, own) || isUnknownValue(kind, name, own)
  }
  if (isLinkAlone) sendLink(plan, here, rows)
  // Most items are the same on both sides: nothing is copied for them.
  if (Object.keys(taken).length > 0 || taking !== undefined)
    plan.put({
      ...here,
      fields: { ...here.fields, ...taken },
      ...(taking !== undefined && { calendar: taking }),
    })
  return isSomethingAdded
}

/**
 * Every live item of the account. Returns the items of this device to which it
 * lacked something.
 */
export function mergeAccount(plan: Plan, account: InAccount, rule: Rule) {
  const added: LocalRecord[] = []
  for (const [key, item] of account.live) {
    if (plan.rowsOf(key).some(isDeletion)) continue
    const here = plan.records.get(key)
    if (here) {
      if (mergeItem(plan, here, item, rule))
        added.push(plan.records.get(key) ?? here)
      continue
    }
    // The deletion of an event speaks for its tasks: they do not come back.
    const event = getEventOf(item.kind, item.fields)
    const eventKey = keyOf({ kind: "personalEvent", record: event ?? "" })
    if (event !== null && plan.rowsOf(eventKey).some(isDeletion)) continue
    const { kind, record, fields, calendar } = item
    plan.put({
      kind,
      record,
      fields,
      ...(calendar !== undefined && { calendar }),
    })
  }
  return added
}

/** What the account lacks: absence never deletes, on either side. */
export type Missing = {
  readonly item: LocalRecord
  /** False for a calendar the server no longer has: it stays here only. */
  readonly isSent: boolean
}

/**
 * Sends the items that the account neither has nor deleted. What this version does
 * not know waits in the queue for the one that knows it.
 */
export function sendMissing(plan: Plan, account: InAccount): Missing[] {
  const missing: Missing[] = []
  for (const [key, item] of plan.records) {
    if (account.live.has(key) || account.deleted.has(key)) continue
    missing.push({ item, isSent: item.calendar !== null })
    sendKnown(plan, item)
    holdUnknown(plan, item)
  }
  return missing
}

/** The item with the fields that this version knows. */
function sendKnown(plan: Plan, item: LocalRecord) {
  const key = keyOf(item)
  const rows = keepLastCreation(plan, key)
  // Accepted above the end of this download, which cannot hold it yet.
  if (rows.some(({ accepted }) => accepted !== null)) return

  const known = knownFieldsOf(item.kind)
  const own = known.filter((name) => has(item.fields, name))
  // Only a newer version could say what this is.
  if (own.length === 0) return
  const required = requiredFieldsOf(item.kind)
  const creation = rows.find(isCreation)
  // A creation that was refused waits for the student.
  if (creation && creation.refused.length > 0) return
  // Added again, or accepted before a restore, it names only what it wrote. The
  // rest was not typed then, so it goes without that time.
  const isPart =
    creation?.fields.length === 0 ||
    required.some(
      (name) => own.includes(name) && !creation?.fields.includes(name),
    )
  if (!creation || isPart) {
    const held = getHeldFields(rows)
    const free = own.filter(
      (name) => !held.has(name) || required.includes(name),
    )
    // A mark may have one value, which waits: the server takes no empty change.
    const names = free.length > 0 ? free : own.slice(0, 1)
    const refused =
      item.calendar === null
        ? [{ field: null, reason: "calendar_not_found" as const }]
        : []
    // Before the edits that wait: alone, they would be `incomplete`.
    const repair = plan.makeRepair(item, "create", names, refused)
    const edits = creation ? plan.splitCreation(rows, creation) : rows
    plan.rows.set(key, [repair, ...edits])
    return
  }
  plan.rows.set(key, rows)
  const held = getHeldFields(rows)
  for (const name of own)
    if (!held.has(name)) plan.addRow(plan.makeRepair(item, "set", [name]))
}

/**
 * An item of a kind that this version does not know waits whole. Of another one,
 * each field waits alone: the account may get a value for one of them meanwhile. Also
 * when the account took a change of the item above the end of this download: one row
 * too many ends by itself, and one too few would lose the value.
 */
function holdUnknown(plan: Plan, item: LocalRecord) {
  const names = getUnknownNames(item)
  const rows = plan.rowsOf(keyOf(item))
  if (isKnownKind(item.kind)) {
    const held = getHeldFields(rows)
    for (const name of names)
      if (!held.has(name)) plan.addRow(plan.makeRepair(item, "set", [name]))
    return
  }
  const isSent = rows.some((row) => isCreation(row) || row.accepted !== null)
  if (isSent || names.length === 0) return
  // The version that knows the kind also knows which fields a creation needs.
  const repair = plan.makeRepair(item, "create", names)
  plan.rows.set(keyOf(item), [repair, ...rows])
}

/**
 * True when leaving the item out would lose something: emptied subjects and
 * marks say nothing.
 */
export const isWorthAsking = (item: LocalRecord) =>
  !["subject", "classMark", "dateMark"].includes(item.kind) ||
  hasTyped(item.fields) ||
  holdsUnknown(item)
