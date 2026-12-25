import { compare as realCompare } from "../../../src/sync/comparison"
import type {
  AnyRecord,
  Compare,
  Edit,
  LocalRecord,
  NetworkAnswer,
  PageAnswer,
  QueueRow,
  Restore,
  Snapshot,
  SyncAnswer,
  SyncMemory,
  SyncNetwork,
  SyncOperation,
  SyncRequest,
} from "../../../src/sync/contract"
import {
  createSyncClient,
  type EngineOptions,
  queueEdit,
} from "../../../src/sync/engine"
import { createMemoryStorage } from "../../../src/sync/testing"

// One device whose server is written by hand, answer after answer. For the
// moments that a whole simulated server cannot choose.

export const SERVER = "https://api.example.test"
export const ACCOUNT = "10000000-0000-4000-8000-000000000001"
export const OTHER_ACCOUNT = "10000000-0000-4000-8000-000000000002"
export const EPOCH_A = "20000000-0000-4000-8000-00000000000a"
export const EPOCH_B = "20000000-0000-4000-8000-00000000000b"
export const EPOCH_C = "20000000-0000-4000-8000-00000000000c"
export const EVENT = "30000000-0000-4000-8000-000000000001"
export const TASK = "30000000-0000-4000-8000-000000000002"
export const NOW = Date.UTC(2026, 9, 1, 8)
export const PERSON = "a".repeat(32)

export const iso = (time: number) => new Date(time).toISOString()

export const MEMORY: SyncMemory = {
  status: "on",
  account: ACCOUNT,
  person: PERSON,
  server: SERVER,
  epoch: EPOCH_A,
  position: 41,
  restores: [],
  format: 1,
  lastSyncAt: null,
  stopped: null,
  lastError: null,
  countDifference: null,
}

export const FIELDS = {
  title: "Dentist",
  color: "#112233",
  time: {
    startsAt: "2026-10-02T08:00:00.000Z",
    endsAt: "2026-10-02T09:00:00.000Z",
  },
}
export const event = (
  fields: LocalRecord["fields"] = {},
  record = EVENT,
): LocalRecord => ({
  kind: "personalEvent",
  record,
  fields: { ...FIELDS, ...fields },
})
export const task = (
  text: string,
  record = TASK,
  owner = EVENT,
): LocalRecord => ({
  kind: "task",
  record,
  fields: {
    owner: { personalEvent: owner },
    text,
    done: false,
    position: "a0",
  },
})
export const row = (more: Partial<QueueRow>): QueueRow => ({
  kind: "personalEvent",
  record: EVENT,
  id: "40000000-0000-4000-8000-000000000001",
  action: "set",
  fields: ["title"],
  at: iso(NOW),
  seen: 41,
  replaces: [],
  accepted: null,
  refused: [],
  ...more,
})
export const setTitle = (title: string): Edit => ({
  do: "change",
  kind: "personalEvent",
  record: EVENT,
  fields: { title },
})

export const ok = <T>(answer: T): NetworkAnswer<T> => ({ status: "ok", answer })
export const OFFLINE = { status: "none", isOffline: true } as const

/** The last page, unless `more` says something else. */
export const page = (more: Partial<PageAnswer> = {}): SyncAnswer =>
  ({
    epoch: EPOCH_A,
    restart: false,
    restores: null,
    results: [],
    records: [],
    position: 41,
    more: false,
    count: 1,
    ...more,
  }) as PageAnswer
export const restart = (
  epoch: string,
  restores: readonly Restore[],
): SyncAnswer => ({
  epoch,
  restart: true,
  restores,
  results: [],
  records: [],
  position: 0,
  more: false,
  count: null,
})
export const live = (item: LocalRecord, version: number): AnyRecord => ({
  ...item,
  version,
})

type Serve = (
  request: SyncRequest,
) => NetworkAnswer<SyncAnswer> | Promise<NetworkAnswer<SyncAnswer>>

/** A device with what `stored` writes. Each request takes the next answer. */
export async function createDevice(
  stored: readonly SyncOperation[],
  {
    compare = realCompare,
    network = {},
    ...options
  }: Partial<Omit<EngineOptions, "network">> & {
    network?: Partial<SyncNetwork>
    compare?: Compare
  } = {},
) {
  let ids = 0
  let now = NOW
  const newId = () =>
    `50000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`
  const storage = createMemoryStorage({
    keeps: "device",
    queueEdit,
    newId,
    now: () => iso(now),
  })
  const read = (): Promise<Snapshot> => storage.read("all")
  await storage.apply(stored, (await read()).revision)
  const requests: SyncRequest[] = []
  const answers: Serve[] = []
  const none = () => Promise.resolve(OFFLINE)
  let onApply: (() => Promise<unknown>) | null = null
  let isFull = false
  const open = () =>
    createSyncClient({
      storage: {
        ...storage,
        apply: async (operations, revision) => {
          const before = onApply
          onApply = null
          await before?.()
          if (isFull) throw new Error("No space left")
          return storage.apply(operations, revision)
        },
      },
      server: SERVER,
      whenDeleted: "keepData",
      // The one of `MEMORY`, so that no test starts with a full download.
      format: 1,
      platform: { now: () => now, newId, random: () => 0.5 },
      ...options,
      compare,
      network: {
        sync: async (request) => {
          requests.push(structuredClone(request))
          return (await answers.shift()?.(request)) ?? OFFLINE
        },
        readAccount: none,
        startAccount: none,
        matchCalendars: () => Promise.resolve(ok({ matches: [] })),
        ...network,
      },
    })
  return {
    client: open(),
    /** Another tab of the same browser. */
    openTab: open,
    storage,
    requests,
    read,
    save: storage.save,
    /** Written straight in the storage, as another tab does. */
    write: async (...operations: readonly SyncOperation[]) =>
      storage.apply(operations, (await read()).revision),
    /** The next request gets this. A function may do something meanwhile. */
    answer: (...next: readonly (SyncAnswer | Serve)[]) => {
      answers.push(
        ...next.map((one): Serve =>
          typeof one === "function" ? one : () => ok(one),
        ),
      )
    },
    /** Between the moment the engine decides and the moment it writes. */
    beforeNextWrite: (work: () => Promise<unknown>) => {
      onApply = work
    },
    fill: (isDiskFull: boolean) => {
      isFull = isDiskFull
    },
    setNow: (time: number) => {
      now = time
    },
  }
}

export const joined = (
  memory: Partial<SyncMemory> = {},
  records: readonly LocalRecord[] = [event()],
  rows: readonly QueueRow[] = [],
): SyncOperation[] => [
  { do: "remember", memory: { ...MEMORY, ...memory } },
  ...records.map((record) => ({ do: "put", ...record }) as const),
  ...rows.map((one) => ({ do: "queue", row: one }) as const),
]
