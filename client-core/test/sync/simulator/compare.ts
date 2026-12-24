import {
  type AnyRecord,
  type Compare,
  type ComparisonInput,
  type FieldDifference,
  type Fields,
  type KindName,
  type LocalRecord,
  type QueueRow,
  type RecordRef,
  type Snapshot,
  type SyncOperation,
  isKnownKind,
  KINDS,
} from "../../../src/sync/contract"
import { isDeletion } from "../../../src/sync/engine/answer"
import { mergeCalendar } from "../../../src/sync/engine/calendars"
import { Draft } from "../../../src/sync/engine/draft"
import {
  getContents,
  getName,
  isEventDeletedHere,
} from "../../../src/sync/engine/items"
import { applyDeletions } from "../../../src/sync/engine/offers"
import {
  isCreating,
  isDeleting,
  isOnlyHere,
  isSame,
  keyOf,
} from "../../../src/sync/engine/rows"
import { getCommonPoint, lowerRows } from "./commonPoint"

// A stand-in for the comparison of T42: the rules of D11, and the shortest form
// of those of D04. T54 deletes this file and gives the real one to the world.

/**
 * A device that comes back to its account: the rows count from the common point,
 * and what the account deleted or merged is done.
 */
function settle(
  { device, downloaded, now, newId }: ComparisonInput,
  commonPoint: number,
  isAhead: boolean,
): { device: Snapshot; operations: readonly SyncOperation[] } {
  const draft = new Draft(device)
  // The tables were emptied: these edits name values that are not here.
  draft.unqueue(
    draft.queue.filter((row) => {
      const { fields } = draft.record(row) ?? {}
      const isHere = row.fields.every((name) => fields && name in fields)
      return row.action !== "delete" && !isHere
    }),
  )
  const lowered = lowerRows(draft.queue, commonPoint)
  const isLeft = new Set(lowered.map(({ id }) => id))
  draft.unqueue(draft.queue.filter(({ id }) => !isLeft.has(id)))
  for (const row of lowered) draft.enqueue(row)

  const live = new Set(
    downloaded.filter(({ deleted }) => deleted !== true).map(keyOf),
  )
  for (const { record, mergedInto } of downloaded)
    if (mergedInto !== undefined)
      mergeCalendar({ draft, newId, comes: live }, record, mergedInto)
  // Everything comes again here: what the device already learnt is not told a
  // second time.
  const isNews = (ref: RecordRef & { version: number }) =>
    ref.version > commonPoint ||
    draft.record(ref) !== undefined ||
    draft.rowsOf(ref).some(isDeleting)
  // The restored server may have lost a text of before this deletion, and then
  // nobody else can offer it.
  const withLostText = (one: AnyRecord): AnyRecord => {
    if (!isAhead || one.version <= commonPoint || !isKnownKind(one.kind))
      return one
    const { fields = {} } = draft.record(one) ?? {}
    const texts = KINDS[one.kind].offeredBack.flatMap((name) =>
      fields[name] == null ? [] : [[name, fields[name]] as const],
    )
    return texts.length === 0
      ? one
      : {
          ...one,
          discarded: { ...Object.fromEntries(texts), ...one.discarded },
        }
  }
  applyDeletions({
    draft,
    now,
    newId,
    deleted: downloaded
      .filter((one) => isDeletion(one) && isNews(one))
      .map(withLostText),
    has: (ref) => draft.record(ref) !== undefined || live.has(keyOf(ref)),
  })
  return {
    device: { ...device, queue: draft.queue, records: draft.records },
    operations: draft.getOperations(),
  }
}

export const standInCompare: Compare = (input) => {
  const { memory } = input.device
  const { download, account, now, newId } = input
  const isSameAccount =
    memory !== null &&
    memory.status !== "deleted" &&
    memory.account === download?.account
  const commonPoint =
    isSameAccount && download ? getCommonPoint(memory, download) : 0
  // It went further than the point it shares with the restored server.
  const isAhead =
    isSameAccount &&
    memory.epoch !== download?.epoch &&
    memory.position > commonPoint
  const { device, operations } = isSameAccount
    ? settle(input, commonPoint, isAhead)
    : { device: input.device, operations: [] }
  // On its own account, the server answers `merged` to the creation.
  const calendarMatches = isSameAccount ? [] : input.calendarMatches
  const { queue } = device
  const downloaded = input.downloaded.filter(
    (record) => !isEventDeletedHere(queue, record),
  )

  const add: SyncOperation[] = [...operations]
  const added: LocalRecord[] = []
  const differences: FieldDifference[] = []
  const live = new Map(
    downloaded.flatMap(({ kind, record, fields, calendar, deleted }) =>
      deleted
        ? []
        : [
            [
              keyOf({ kind, record }),
              {
                kind,
                record,
                fields: fields ?? {},
                ...(calendar !== undefined && { calendar }),
              } satisfies LocalRecord,
            ] as const,
          ],
    ),
  )
  const repair = (
    { kind, record }: LocalRecord,
    action: QueueRow["action"],
    fields: readonly string[],
  ) =>
    add.push({
      do: "queue",
      row: {
        kind,
        record,
        id: newId(),
        action,
        fields,
        at: null,
        seen: commonPoint,
        replaces: [],
        accepted: null,
        refused: [],
      },
    })

  const met = new Set<string>()
  for (const local of device.records) {
    const match = calendarMatches.find(
      ({ token }) => token === local.calendar?.token,
    )
    const into =
      match && match.subscription !== local.record && !live.has(keyOf(local))
        ? { kind: "calendar", record: match.subscription }
        : null
    if (into)
      add.push({ do: "moveCalendar", from: local.record, to: into.record })
    const ref = into ?? local
    const theirs = live.get(keyOf(ref))
    met.add(keyOf(ref))
    const rows = queue.filter((row) => keyOf(row) === keyOf(local))
    if (!theirs) {
      // The account lacks it. Its creation may wait already.
      const creation = rows.find(({ action }) => action === "create")
      if (creation) {
        // Accepted once, it names only what it wrote. The rest is lacking too.
        const held = new Set(rows.flatMap((row) => row.fields))
        const lacked = Object.keys(local.fields).filter(
          (name) => !held.has(name),
        )
        if (creation.refused.length === 0 && lacked.length > 0)
          repair(local, "set", lacked)
        continue
      }
      repair(local, "create", Object.keys(local.fields))
      added.push(local)
      continue
    }
    const own = new Set(rows.filter(isOnlyHere).flatMap((row) => row.fields))
    const taken: Record<string, Fields[string]> = {}
    for (const [name, value] of Object.entries(theirs.fields)) {
      const mine = local.fields[name]
      if (own.has(name) || isSame(value, mine)) continue
      if (isAhead && mine !== undefined) {
        repair(local, "set", [name])
        continue
      }
      taken[name] = value
      if (!isSameAccount && mine !== undefined && mine !== null)
        differences.push({
          kind: local.kind as KindName,
          record: ref.record,
          name: getName(local, local.fields),
          field: name,
          onDevice: mine,
          inAccount: value,
        })
    }
    for (const name of Object.keys(local.fields))
      if (!(name in theirs.fields) && !own.has(name))
        repair({ ...local, record: ref.record }, "set", [name])
    const { calendar, ...rest } = theirs
    const isTaken = calendar !== undefined && !rows.some(isCreating)
    add.push({
      do: "put",
      ...rest,
      fields: taken,
      ...(isTaken && { calendar }),
    })
  }
  for (const [key, theirs] of live)
    if (
      !met.has(key) &&
      !queue.some((row) => isDeleting(row) && keyOf(row) === key)
    )
      add.push({ do: "put", ...theirs })

  const isQuestion =
    !isSameAccount && (account !== "open" || device.records.length > 0)
  const inAccount = [...live.values()]
  return {
    sheet: isQuestion
      ? {
          account:
            account !== "open"
              ? "notStarted"
              : live.size > 0
                ? "full"
                : "empty",
          isFromOtherAccount: memory !== null && memory.status !== "deleted",
          onDevice: getContents(device.records),
          inAccount: getContents(inAccount),
          added: getContents(added),
          replaces: device.records.length > 0 ? device.setAside : null,
        }
      : null,
    differences,
    add,
    doNotAdd: [
      { do: "setAside", savedAt: now },
      { do: "erase", parts: ["records", "queue", "offers"] },
      ...inAccount.map((record) => ({ do: "put", ...record }) as const),
    ],
  }
}
