import {
  type AnyChange,
  type AnyRecord,
  type ChangeResult,
  type Fields,
  type Instant,
  type PageAnswer,
  type QueueRow,
  type RecordRef,
  type Refusal,
  REFUSAL_REASONS,
  type Snapshot,
  type SyncOperation,
  type SyncRequest,
} from "../contract"
import { mergeCalendar } from "./calendars"
import { Draft } from "./draft"
import { getRestoredId } from "./derivedIds"
import { getOwnerEvent, isEventDeletedHere } from "./items"
import {
  applyDeletions,
  besideRef,
  closeRestored,
  eventRef,
  getRestoredRefs,
} from "./offers"
import { getItems } from "./earlierOffers"
import {
  accept,
  isDeleting,
  isLaterThan,
  isOnlyHere,
  isSame,
  isWaiting,
  keyOf,
  refuse,
  renew,
  sendRefused,
  toEdits,
} from "./rows"

type Page = Pick<PageAnswer, "results" | "records" | "position" | "more">

type Context = {
  readonly draft: Draft
  readonly newId: () => string
  /** The live items of the page, by key. */
  readonly comes: ReadonlySet<string>
  /** All the items of the page, by key, also the deleted ones. */
  readonly told: ReadonlySet<string>
}

type Result<S extends ChangeResult["status"]> = Extract<
  ChangeResult,
  { status: S }
>

/** A newer server may give a reason that this version does not know. */
const toKnown = (refused: readonly Refusal[]): readonly Refusal[] =>
  refused.map((refusal) =>
    REFUSAL_REASONS.includes(refusal.reason)
      ? refusal
      : { ...refusal, reason: "invalid" },
  )

/** An optional field left out of a creation is an edit of its own from now on. */
function keepRefused(
  { draft, newId }: Context,
  row: QueueRow,
  refused: readonly Refusal[],
): void {
  for (const refusal of toKnown(refused)) {
    const { field } = refusal
    const isCorrected = draft
      .rowsOf(row)
      .some(
        (other) =>
          other.id !== row.id &&
          isOnlyHere(other) &&
          other.fields.includes(field ?? ""),
      )
    if (field === null || isCorrected) continue
    draft.enqueue({
      ...row,
      id: newId(),
      action: "set",
      fields: [field],
      replaces: [],
      accepted: null,
      refused: [refusal],
    })
  }
}

function applyOk(
  context: Context,
  change: AnyChange,
  { version, older = [], refused = [] }: Result<"ok">,
): void {
  const { draft } = context
  const left = new Set([...older, ...refused.map(({ field }) => field)])
  const isWritten = (field: string) => !left.has(field)
  const row = draft.row(change.id)

  // A later edit of the same field saw this one: the student typed both.
  const written = Object.keys(change.set ?? {}).filter(isWritten)
  for (const later of draft.rowsOf(change))
    if (
      isOnlyHere(later) &&
      later.id !== change.id &&
      later.action === "set" &&
      later.fields.every((field) => written.includes(field))
    )
      draft.enqueue({ ...later, seen: Math.max(later.seen, version) })

  if (!row) return
  keepRefused(context, row, refused)
  draft.enqueue({
    ...accept(row, version),
    fields: row.fields.filter(isWritten),
  })
}

/**
 * The server does not have the item, and this device does. It is sent whole, as
 * a repair, before the edit. A calendar added again names only what was typed.
 */
function sendWhole({ draft, newId }: Context, row: QueueRow): boolean {
  const record = draft.record(row)
  if (!record || row.action === "delete") return false
  const rows = draft.rowsOf(row).filter(isOnlyHere)
  if (rows.some((one) => one.action === "create" && one.id !== row.id))
    return false
  const isWhole = Object.keys(record.fields).every((name) =>
    row.fields.includes(name),
  )
  if (row.action === "create" && isWhole) return false
  const later = rows.flatMap(toEdits)
  draft.unqueue(rows)
  draft.enqueue({
    ...row,
    id: newId(),
    action: "create",
    fields: Object.keys(record.fields),
    at: null,
    seen: 0,
    replaces: [],
  })
  for (const edit of later) draft.enqueue(renew(edit, newId()))
  return true
}

/** Whether the student changed what the server refused, during the request. */
function isCorrected(
  { draft }: Context,
  change: AnyChange,
  refused: readonly Refusal[],
): boolean {
  const here = draft.record(change)?.fields ?? {}
  return Object.entries(change.set ?? {}).some(
    ([name, sent]) =>
      !isSame(here[name], sent) &&
      refused.some(({ field }) => field === null || field === name),
  )
}

/** Only the row with this id: the student may have corrected the text since. */
function applyRefusal(
  context: Context,
  change: AnyChange,
  refused: readonly Refusal[],
): void {
  const { draft, newId } = context
  const row = draft.row(change.id)
  if (!row) return
  const isIncomplete = refused.some(({ reason }) => reason === "incomplete")
  if (isIncomplete && sendWhole(context, row)) return
  // Refused with a creation that goes again, so it goes again after it.
  const isBehind =
    isIncomplete &&
    row.action === "set" &&
    draft.rowsOf(row).some((one) => one.action === "create" && isWaiting(one))
  const isAgain =
    row.action === "create" && isCorrected(context, change, refused)
  if (!isBehind && !isAgain) {
    draft.enqueue(refuse(row, toKnown(refused)))
    return
  }
  draft.unqueue([row])
  draft.enqueue(renew(row, newId()))
}

/** The value here is the only one for a refused field of a merged creation. */
function keepRefusedOfMerged(
  context: Context,
  change: AnyChange,
  { into, refused = [] }: Result<"merged">,
): void {
  const { draft } = context
  const row = draft.row(change.id)
  const kept = { kind: change.kind, record: into }
  const values = draft.record(change)?.fields ?? {}
  const present = draft.record(kept)?.fields
  mergeCalendar(context, change.record, into)
  if (!row || !present) return
  for (const refusal of refused) {
    const { field } = refusal
    const value = field === null ? undefined : values[field]
    if (field === null || value === undefined || field in present) continue
    draft.putFields(kept, { [field]: value })
    keepRefused(context, { ...row, ...kept }, [refusal])
  }
}

/** What the server answered to each change. Returns those that say `gone`. */
function applyResults(
  context: Context,
  changes: readonly AnyChange[],
  results: readonly ChangeResult[],
): readonly AnyChange[] {
  const { draft } = context
  const byId = new Map(changes.map((change) => [change.id, change]))
  const gone: AnyChange[] = []
  for (const result of results) {
    const change = byId.get(result.id)
    if (!change) continue
    const row = draft.row(result.id)
    switch (result.status) {
      case "ok":
        applyOk(context, change, result)
        break
      case "older":
        // The value that stays comes with the answer.
        if (row) keepRefused(context, row, result.refused ?? [])
        if (row) draft.unqueue([row])
        // Nothing comes, so the account has no such item: after a merge, a copy
        // of this device named this creation, and the server never wrote it.
        if (row?.action === "create" && !context.told.has(keyOf(row)))
          draft.enqueue(renew(row, context.newId()))
        break
      case "gone":
        gone.push(change)
        break
      case "merged":
        keepRefusedOfMerged(context, change, result)
        break
      case "refused":
        applyRefusal(context, change, result.refused)
        break
      default:
        // A newer server may answer something else: the change waits.
        break
    }
  }
  return gone
}

/** The values of the account, but for those that these rows replace. */
function withoutFieldsOf(rows: readonly QueueRow[], fields: Fields): Fields {
  const own = new Set(rows.flatMap((row) => row.fields))
  return Object.fromEntries(
    Object.entries(fields).filter(([name]) => !own.has(name)),
  )
}

/** A live item as the account has it. What waits here is kept. */
function receive(
  { draft, newId }: Context,
  { kind, record, version, fields = {}, calendar }: AnyRecord,
): void {
  const ref = { kind, record }
  const sent = sendRefused(draft.rowsOf(ref), newId)
  if (sent) {
    draft.unqueue(draft.rowsOf(ref))
    for (const row of sent) draft.enqueue(row)
  }
  const rows = draft.rowsOf(ref)
  if (rows.some(isDeleting) || isEventDeletedHere(draft.queue, { fields }))
    return
  const isHere = draft.record(ref) !== undefined
  // The tables were emptied: the rows name values that no longer exist.
  if (!isHere) draft.unqueue(rows)
  const later = isHere ? rows.filter((row) => isLaterThan(row, version)) : []
  // The student added this calendar again: the server may still take the link, or
  // took it after this version.
  const hasOwnLink = later.some(
    ({ action, refused }) => action === "create" && refused.length === 0,
  )
  draft.put({
    ...ref,
    fields: withoutFieldsOf(later, fields),
    ...(calendar !== undefined && !hasOwnLink && { calendar }),
  })
}

/** Deleted, and not merged into another one. */
export const isDeletion = ({ deleted, mergedInto }: AnyRecord): boolean =>
  deleted === true && mergedInto === undefined

/**
 * The items to read before deciding: those of the answer and of the queue, and
 * those that say whether an offer was restored, or an item that is deleted now.
 */
export function getRefsToAnswer(
  { queue, offers, records }: Snapshot,
  { records: received, results }: Pick<Page, "records" | "results">,
): readonly RecordRef[] {
  // The page may hold only one of the two: the result, or the record.
  const mergedInto = [
    ...received.flatMap(({ mergedInto: into }) => into ?? []),
    ...results.flatMap((one) => (one.status === "merged" ? one.into : [])),
  ].map((record) => ({ kind: "calendar", record }))
  const local = new Map(records.map((record) => [keyOf(record), record]))
  const isGone = new Set(
    results.filter(({ status }) => status === "gone").map(({ id }) => id),
  )
  const deletions: readonly (RecordRef & Pick<AnyRecord, "discarded">)[] = [
    ...received.filter(isDeletion),
    ...queue.filter(({ id }) => isGone.has(id)),
  ]
  const lost = deletions.flatMap(({ kind, record, discarded }) =>
    [discarded, local.get(keyOf({ kind, record }))?.fields].flatMap((fields) =>
      fields ? [{ kind, record, fields }] : [],
    ),
  )
  const owners = [...lost, ...offers.flatMap(getItems)].flatMap(
    ({ fields }) => getOwnerEvent(fields) ?? [],
  )
  const events = [...new Set(owners)].flatMap((event) => [
    event,
    getRestoredId(eventRef(event)),
  ])
  const refs = [
    ...received,
    ...queue,
    ...mergedInto,
    ...getRestoredRefs(offers),
    ...deletions.map((ref) => ({ ...ref, record: getRestoredId(ref) })),
    ...lost.map(besideRef),
    ...events.map(eventRef),
  ]
  return [
    ...new Map(
      refs.map(({ kind, record }) => [
        keyOf({ kind, record }),
        { kind, record },
      ]),
    ).values(),
  ]
}

/** The fields of each change where the account keeps another value, as this answer says. */
const getNotTaken = (
  queue: readonly QueueRow[],
  results: readonly ChangeResult[],
): ReadonlyMap<string, readonly string[]> => {
  const answers = new Map(results.map((result) => [result.id, result]))
  return new Map(
    queue.flatMap(({ id, fields }) => {
      const answer = answers.get(id)
      if (answer?.status === "older") return [[id, fields] as const]
      return answer?.status === "ok" && answer.older
        ? [[id, answer.older] as const]
        : []
    }),
  )
}

/**
 * What one page changes on this device, in one transaction with its position.
 * `snapshot` was read after the answer: the student may have written meanwhile.
 */
export function applyPage(
  snapshot: Snapshot,
  { changes }: Pick<SyncRequest<AnyChange>, "changes">,
  { results, records, position, more }: Page,
  { now, newId }: { readonly now: Instant; readonly newId: () => string },
): readonly SyncOperation[] {
  const draft = new Draft(snapshot)
  const live = records.filter(({ deleted }) => deleted !== true)
  const coming = new Map(live.map((record) => [keyOf(record), record]))
  const comes = new Set(coming.keys())
  const told = new Set(records.map(keyOf))
  const context = { draft, newId, comes, told }
  const gone = applyResults(context, changes, results)
  for (const { record, mergedInto } of records)
    if (mergedInto !== undefined) mergeCalendar(context, record, mergedInto)

  // As this device shows the item once the page is read.
  const find = (ref: RecordRef): Fields | undefined => {
    const here = draft.record(ref)?.fields
    const next = coming.get(keyOf(ref))
    if (!here || !next) return here ?? (next && (next.fields ?? {}))
    const rows = draft.rowsOf(ref)
    const later = rows.filter((row) => isLaterThan(row, next.version))
    return { ...here, ...withoutFieldsOf(later, next.fields ?? {}) }
  }
  const deleted = records.filter(isDeletion)
  const isDeleted = new Set(deleted.map(keyOf))
  // `gone` names one change, and its item comes with it. A copied phone may send one that
  // a deletion replaced on the other phone, while the account still has the item: then only
  // this change is over. An item that does not come was deleted long ago, or merged.
  applyDeletions({
    draft,
    deleted: [
      ...deleted,
      ...gone.filter(
        (ref) => !isDeleted.has(keyOf(ref)) && !comes.has(keyOf(ref)),
      ),
    ],
    over: gone.filter((ref) => comes.has(keyOf(ref))),
    find,
    findComing: (ref) => coming.get(keyOf(ref))?.fields,
    isCut: more,
    now,
    newId,
  })
  for (const record of live) receive(context, record)
  // It goes with its event, which is deleted here. Until then the item shows a text that
  // the account may have replaced, and nothing says it later.
  const keptBack = new Map(
    live
      .filter((record) => isEventDeletedHere(draft.queue, record))
      .map((record) => [keyOf(record), find(record)]),
  )
  draft.unqueue(
    draft.queue.filter(
      ({ accepted }) => accepted !== null && accepted <= position,
    ),
  )
  // Last: a row that is still in the queue waits for a page.
  closeRestored(draft, (ref) => draft.record(ref)?.fields, {
    offers: snapshot.offers,
    records: snapshot.records,
    queue: snapshot.queue,
    keptBack,
    notTaken: getNotTaken(snapshot.queue, results),
    now,
  })
  return draft.getOperations()
}
