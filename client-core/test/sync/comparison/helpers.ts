import { expect } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  AnyChange,
  AnyRecord,
  Compare,
  Comparison,
  ComparisonInput,
  Download,
  Fields,
  LocalRecord,
  PageAnswer,
  QueueRow,
  Snapshot,
  SyncMemory,
  SyncOperation,
} from "../../../src/sync/contract"
import { isKnownKind, KINDS } from "../../../src/sync/contract"
import { createMemoryStorage } from "../../../src/sync/testing"
import type { ServerState, StoredRecord } from "../examples"
import {
  ACCOUNT,
  CALENDARS,
  EPOCH,
  FORMER_EPOCH,
  MONDAY,
  NOW,
  request,
  server,
} from "../examples/data"
import { answerOf } from "../model"

// A device in the storage in memory, an account in the model of the server, and
// the comparison between both, applied as the engine will.

/** The epoch of the device before the restore. The account now has `EPOCH`. */
export const BEFORE = FORMER_EPOCH

/** Who is signed in, and who joined the account that the device remembers. */
export const PERSON = "a".repeat(32)
export const OTHER_PERSON = "b".repeat(32)

export const memory = (rest: Partial<SyncMemory> = {}): SyncMemory => ({
  status: "on",
  account: ACCOUNT,
  person: PERSON,
  server: "https://api.example",
  epoch: EPOCH,
  position: 50,
  restores: [],
  format: 1,
  lastSyncAt: MONDAY,
  stopped: null,
  lastError: null,
  countDifference: null,
  ...rest,
})

export const item = (
  kind: string,
  record: string,
  fields: Fields,
  rest: Pick<LocalRecord, "calendar"> = {},
): LocalRecord => ({ kind, record, fields, ...rest })

/** An edit that waits, typed on Monday when the device was at 50. */
export const row = (
  { kind, record }: { kind: string; record: string },
  id: string,
  fields: readonly string[],
  rest: Partial<QueueRow> = {},
): QueueRow => ({
  kind,
  record,
  id,
  action: "set",
  fields,
  at: MONDAY,
  seen: 50,
  replaces: [],
  accepted: null,
  refused: [],
  ...rest,
})

export type Device = {
  records?: readonly LocalRecord[]
  queue?: readonly QueueRow[]
  memory?: SyncMemory | null
  offers?: Snapshot["offers"]
  /** The copy of an earlier joining, with what it holds. */
  setAside?: { savedAt: string; records: readonly LocalRecord[] }
}

export async function openDevice(device: Device) {
  const storage = createMemoryStorage()
  const { setAside } = device
  const copied: readonly SyncOperation[] = setAside
    ? [
        ...setAside.records.map((one) => ({ do: "put" as const, ...one })),
        { do: "setAside", savedAt: setAside.savedAt },
        { do: "erase", parts: ["records"] },
      ]
    : []
  await storage.apply(
    [
      ...copied,
      ...(device.records ?? []).map((one) => ({ do: "put" as const, ...one })),
      ...(device.queue ?? []).map((one) => ({
        do: "queue" as const,
        row: one,
      })),
      ...(device.offers ?? []).map((offer) => ({
        do: "offer" as const,
        offer,
      })),
      ...(device.memory
        ? [{ do: "remember" as const, memory: device.memory }]
        : []),
    ],
    0,
  )
  return storage
}

/** The account with its calendars of the server. */
export const account = (
  version: number,
  records: StoredRecord[],
  rest: Partial<ServerState> = {},
) => server(version, records, { calendars: CALENDARS, ...rest })

const asPage = (answer: ReturnType<typeof answerOf>): PageAnswer => {
  if (answer.restart) throw new Error("The request was not in this epoch")
  return answer
}

export const downloadOf = (state: ServerState) =>
  asPage(answerOf(state, request(0, [], { epoch: state.account.epoch })))

/** What the engine would send, read from the items as they are now. */
export function changesOf({ queue, records }: Snapshot): AnyChange[] {
  return queue.flatMap((one): AnyChange[] => {
    const { id, kind, record, at, seen, replaces } = one
    if (one.accepted !== null || one.refused.length > 0) return []
    if (!isKnownKind(kind)) return []
    const known: readonly string[] = KINDS[kind].fields
    // It waits for the version that knows the field.
    if (
      one.action === "set" &&
      !one.fields.every((name) => known.includes(name))
    )
      return []
    const head = { id, kind, record, at, seen, replaces }
    if (one.action === "delete") return [{ ...head, delete: true }]
    const present = records.find(
      (local) => local.kind === kind && local.record === record,
    )
    if (!present) throw new Error(`Nothing to read for ${kind} ${record}`)
    const set = Object.fromEntries(
      one.fields.map((name) => {
        const value = present.fields[name]
        if (value === undefined) throw new Error(`No ${name} in ${record}`)
        return [name, value]
      }),
    )
    const link = present.calendar?.token
    return one.action === "create" && link !== undefined
      ? [{ ...head, set, link }]
      : [{ ...head, set }]
  })
}

export type Compared = {
  readonly result: Comparison
  readonly before: Snapshot
  readonly after: Snapshot
  /** The account before, and once it received the queue. */
  readonly downloaded: readonly AnyRecord[]
  readonly sent: PageAnswer
  /** The same comparison again, with the result in place. */
  readonly again: Comparison
  /** What the copy set aside gives back, null without one. */
  readonly copy: readonly LocalRecord[] | null
}

/** The last thing that a test does with the storage: the copy is put back. */
async function readCopy(
  storage: ReturnType<typeof createMemoryStorage>,
  revision: Snapshot["revision"],
) {
  await storage.apply([{ do: "putBack" }], revision)
  return (await storage.read("all")).records
}

/**
 * Compares, applies the operations with the memory, sends. Every case also proves
 * that a second comparison finds nothing to do.
 */
export async function compareWith(
  device: Device,
  state: ServerState | null,
  {
    choice = "add",
    run = compare,
    ...rest
  }: Partial<ComparisonInput> & {
    choice?: "add" | "doNotAdd"
    run?: Compare
  } = {},
): Promise<Compared> {
  const storage = await openDevice(device)
  const before = await storage.read("all")
  const page = state && downloadOf(state)
  const download: Download | null = state &&
    page && {
      account: state.account.id,
      epoch: page.epoch,
      position: page.position,
      restores: page.restores ?? [],
      count: page.count,
    }
  let count = 0
  const input = {
    download,
    downloaded: page?.records ?? [],
    account: state ? ("open" as const) : ("none" as const),
    person: PERSON,
    calendarMatches: [],
    now: NOW,
    newId: () => `new-${(count += 1)}`,
    ...rest,
  }
  const result = run({ ...input, device: before })
  const remembered: SyncOperation = {
    do: "remember",
    memory: memory({
      ...(download ?? { position: 0 }),
    }),
  }
  await storage.apply([...result[choice], remembered], before.revision)
  const after = await storage.read("all")
  const present = state ?? account(0, [])
  const changes = changesOf(after)
  const sent = asPage(
    answerOf(present, {
      ...request(0, [], { epoch: present.account.epoch }),
      changes,
    }),
  )
  const again = run({
    ...input,
    device: after,
    account: "open",
    download: download ?? {
      account: ACCOUNT,
      epoch: EPOCH,
      position: 0,
      restores: [],
      count: 0,
    },
  })
  if (run === compare)
    expect({ sheet: again.sheet, add: again.add }).toEqual({
      sheet: null,
      add: [],
    })
  const downloaded = page?.records ?? []
  const copy = after.setAside && (await readCopy(storage, after.revision))
  return { result, before, after, downloaded, sent, again, copy }
}

export const find = (
  records: readonly (LocalRecord | AnyRecord)[],
  { kind, record }: { kind: string; record: string },
) => records.find((one) => one.kind === kind && one.record === record)

/** The rows without the ids, which are only counted. */
export const rowsOf = (snapshot: Snapshot) =>
  snapshot.queue.map(({ kind, record, action, fields, at, seen }) => ({
    kind,
    record,
    action,
    fields,
    at,
    seen,
  }))
