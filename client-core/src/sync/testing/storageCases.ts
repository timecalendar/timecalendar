import {
  type Edit,
  getNotInAccount,
  type LocalRecord,
  type OfferedText,
  type QueueRow,
  type SyncMemory,
  type SyncOperation,
  type SyncStorage,
} from "../contract"

// What every storage must do. A test of the phone (Jest), of the website
// (Vitest) and of the storage in memory run the same list:
//
//   for (const { name, run } of STORAGE_CASES)
//     it(name, async () => run(await openStorage()))
//
// `save` queues with the `QueueEdit` of the engine: a storage that never queues
// an edit fails.

export type StorageUnderTest = {
  /** Empty, and not shared with another case. */
  storage: SyncStorage
  /** The write function of the app, with the edits of one action. */
  save: (edits: readonly Edit[]) => Promise<void>
  /**
   * While true, the database itself refuses every write of a row of the queue,
   * as a full disk would: a trigger that raises, a hook that throws.
   */
  failQueueWrites: (fails: boolean) => Promise<void>
  /**
   * Opens what a closed app left behind, without another word from the storage.
   * Needed when `storage.keeps` is `device`, never called otherwise.
   */
  reopen?: () => Promise<SyncStorage>
}

export type StorageCase = {
  readonly name: string
  readonly run: (tested: StorageUnderTest) => Promise<void>
}

/** JSON with its keys in order: a database may give them back in another. */
const sorted = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : part,
  )

function expectSame(what: string, found: unknown, expected: unknown) {
  if (sorted(found) !== sorted(expected))
    throw new Error(
      `${what}: found ${sorted(found)} instead of ${sorted(expected)}`,
    )
}

const byRecord = <T extends { record: string }>(items: readonly T[]) =>
  [...items].sort((a, b) => (a.record < b.record ? -1 : 1))

/** Reads, then writes on what was read, as the engine does. */
async function apply(
  storage: SyncStorage,
  ...operations: readonly SyncOperation[]
) {
  const { revision } = await storage.read([])
  expectSame("apply", await storage.apply(operations, revision), "applied")
}

async function hasFailed(write: () => Promise<unknown>) {
  try {
    await write()
    return false
  } catch {
    return true
  }
}

const readQueue = async (storage: SyncStorage) => (await storage.read([])).queue

/** Each row, and whether it says when a student typed it. */
const toTimes = (queue: readonly QueueRow[]) =>
  queue.map(({ action, fields, at }) => [
    action,
    [...fields].sort().join(),
    at === null ? "none" : "typed",
  ])

const EVENT: LocalRecord = {
  kind: "personalEvent",
  record: "11111111-1111-4111-8111-111111111111",
  fields: {
    title: "Dentiste",
    color: "#2F6FED",
    time: { startsAt: "2026-10-20T13:00:00Z", endsAt: "2026-10-20T13:30:00Z" },
    location: null,
  },
}

const TASK: LocalRecord = {
  kind: "task",
  record: "22222222-2222-4222-8222-222222222222",
  fields: {
    owner: { personalEvent: EVENT.record },
    text: "Apporter la carte Vitale",
    done: false,
    position: "V",
  },
}

const calendar = (record: string, id: string): LocalRecord => ({
  kind: "calendar",
  record,
  fields: { name: `Calendar ${id}`, visible: true },
  calendar: {
    id,
    token: `token-${id}`,
    name: "L3 Info",
    schoolName: null,
    lastUpdatedAt: "2026-10-04T06:00:00.000Z",
    createdAt: "2026-09-02T08:00:00.000Z",
  },
})

const ROW: QueueRow = {
  kind: EVENT.kind,
  record: EVENT.record,
  id: "33333333-3333-4333-8333-333333333333",
  action: "set",
  fields: ["title"],
  at: "2026-10-04T08:55:02.000Z",
  seen: 12,
  replaces: ["44444444-4444-4444-8444-444444444444"],
  accepted: null,
  refused: [],
}

const MEMORY: SyncMemory = {
  status: "on",
  account: "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02",
  person: "4f0c1d2e3b5a69788796a5b4c3d2e1f0",
  server: "https://api.example.org",
  epoch: "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  position: 12,
  restores: [{ epoch: "5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d", position: 7 }],
  format: 1,
  lastSyncAt: "2026-10-04T09:12:31.000Z",
  stopped: { reason: "updateRequired", since: "2026-10-04T09:12:31.000Z" },
  lastError: "UPDATE_REQUIRED",
  countDifference: { here: 3, inAccount: 4 },
}

const OFFER: OfferedText = {
  kind: EVENT.kind,
  record: EVENT.record,
  fields: EVENT.fields,
  tasks: [TASK],
  deletedHere: false,
  offeredAt: "2026-10-04T09:12:31.000Z",
  closed: false,
  restored: false,
}

/** A second task of the event. */
const OTHER_TASK: LocalRecord = {
  ...TASK,
  record: "66666666-6666-4666-8666-666666666666",
  fields: { ...TASK.fields, text: "Prendre l'ordonnance", position: "k" },
}

/** Another edit that waits, on the task of the event. */
const TASK_ROW: QueueRow = {
  ...ROW,
  kind: TASK.kind,
  record: TASK.record,
  id: "55555555-5555-4555-8555-555555555555",
  fields: ["text"],
  replaces: [],
}

const DOWNLOAD = {
  account: MEMORY.account,
  epoch: MEMORY.epoch,
  position: 9,
  restores: [],
  count: null,
}

export const STORAGE_CASES: readonly StorageCase[] = [
  {
    name: "starts with nothing",
    run: async ({ storage }) => {
      const { revision: _, ...rest } = await storage.read("all")
      expectSame("read", rest, {
        memory: null,
        queue: [],
        records: [],
        download: null,
        offers: [],
        setAside: null,
      })
      expectSame("readDownload", await storage.readDownload(), [])
    },
  },
  {
    name: "replaces the fields named and keeps the others",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT })
      await apply(storage, {
        do: "put",
        kind: EVENT.kind,
        record: EVENT.record,
        fields: { title: "Médecin", description: null },
      })
      expectSame("records", (await storage.read("all")).records, [
        {
          ...EVENT,
          fields: { ...EVENT.fields, title: "Médecin", description: null },
        },
      ])
    },
  },
  {
    name: "tells a cleared field from a field never set",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT })
      const [event] = (await storage.read([EVENT])).records
      expectSame("location", event?.fields.location, null)
      expectSame("description", "description" in (event?.fields ?? {}), false)
    },
  },
  {
    name: "reads the records asked for, and no error for a missing one",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT }, { do: "put", ...TASK })
      const missing = { kind: "task", record: "unknown" }
      const { records } = await storage.read([TASK, missing])
      expectSame("records", records, [TASK])
      await apply(storage, { do: "remove", ...TASK })
      expectSame("records", (await storage.read("all")).records, [EVENT])
    },
  },
  {
    name: "keeps a task whose event leaves, when it gets another event",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT }, { do: "put", ...TASK })
      const other: LocalRecord = {
        ...EVENT,
        record: "77777777-7777-4777-8777-777777777777",
      }
      const owner = { personalEvent: other.record }
      // Two equal events become one, in the order that a comparison gives.
      await apply(
        storage,
        { do: "remove", kind: EVENT.kind, record: EVENT.record },
        { do: "put", ...other },
        { do: "put", kind: TASK.kind, record: TASK.record, fields: { owner } },
      )
      const { records } = await storage.read("all")
      expectSame("records", byRecord(records), [
        { ...TASK, fields: { ...TASK.fields, owner } },
        other,
      ])
    },
  },
  {
    name: "keeps the kinds and the fields of a newer version as they came",
    run: async ({ storage }) => {
      const newer: readonly LocalRecord[] = [
        { ...EVENT, fields: { ...EVENT.fields, mood: { value: [1, null] } } },
        { kind: "grade", record: "algèbre", fields: { value: 15.5 } },
      ]
      await apply(
        storage,
        ...newer.map((record) => ({ do: "put" as const, ...record })),
      )
      await apply(storage, {
        do: "put",
        kind: EVENT.kind,
        record: EVENT.record,
        fields: { title: "Dentiste" },
      })
      const { records } = await storage.read("all")
      expectSame("records", byRecord(records), byRecord(newer))
    },
  },
  {
    name: "keeps the queue in order, and replaces a row in its place",
    run: async ({ storage }) => {
      const second = { ...ROW, id: "second", fields: ["color"] }
      const third: QueueRow = { ...ROW, id: "third", action: "delete" }
      await apply(
        storage,
        { do: "queue", row: ROW },
        { do: "queue", row: second },
        { do: "queue", row: { ...third, fields: [], at: null } },
      )
      const refused: QueueRow = {
        ...ROW,
        accepted: 14,
        refused: [{ field: "title", reason: "too_long" }],
      }
      await apply(
        storage,
        { do: "queue", row: refused },
        { do: "unqueue", ids: ["second", "unknown"] },
      )
      expectSame("queue", (await storage.read([])).queue, [
        refused,
        { ...third, fields: [], at: null },
      ])
    },
  },
  {
    name: "remembers the account, its position and its restores",
    run: async ({ storage }) => {
      await apply(storage, { do: "remember", memory: MEMORY })
      expectSame("memory", (await storage.read([])).memory, MEMORY)
    },
  },
  {
    name: "writes nothing when something changed since it was read",
    run: async ({ storage, save }) => {
      const before = await storage.read([])
      await save([{ do: "create", ...EVENT }])
      const operations: SyncOperation[] = [
        { do: "remove", ...EVENT },
        { do: "remember", memory: MEMORY },
      ]
      expectSame(
        "after an edit",
        await storage.apply(operations, before.revision),
        "stale",
      )
      const seen = await storage.read("all")
      expectSame("records", seen.records, [EVENT])
      expectSame("memory", seen.memory, null)
      await apply(storage, { do: "remember", memory: MEMORY })
      expectSame(
        "after a write of the engine",
        await storage.apply(operations, seen.revision),
        "stale",
      )
    },
  },
  {
    name: "undoes everything when one operation fails",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT })
      const { revision, ...before } = await storage.read("all")
      const unknown = { do: "unknown" } as unknown as SyncOperation
      const operations: SyncOperation[] = [
        { do: "remove", ...EVENT },
        { do: "offer", offer: OFFER },
        { do: "remember", memory: MEMORY },
        unknown,
      ]
      expectSame(
        "rejected",
        await hasFailed(() => storage.apply(operations, revision)),
        true,
      )
      const { revision: _, ...after } = await storage.read("all")
      expectSame("read", after, before)
    },
  },
  {
    name: "saves an edit and its row together, or neither",
    run: async ({ storage, save, failQueueWrites }) => {
      await apply(storage, { do: "remember", memory: MEMORY })
      const { revision, ...before } = await storage.read("all")
      await failQueueWrites(true)
      const operations: SyncOperation[] = [
        { do: "put", ...EVENT },
        { do: "queue", row: ROW },
      ]
      const isApplyRejected = await hasFailed(() =>
        storage.apply(operations, revision),
      )
      const isSaveRejected = await hasFailed(() =>
        save([{ do: "create", ...EVENT }]),
      )
      await failQueueWrites(false)
      expectSame("apply rejected", isApplyRejected, true)
      expectSame("save rejected", isSaveRejected, true)
      const { revision: _, ...after } = await storage.read("all")
      expectSame("read", after, before)
      await save([{ do: "create", ...EVENT }])
      expectSame("records", (await storage.read("all")).records, [EVENT])
    },
  },
  {
    name: "takes one of two writes decided at the same moment",
    run: async ({ storage }) => {
      const { revision } = await storage.read([])
      const answers = await Promise.all(
        [EVENT, TASK].map((record) =>
          storage.apply([{ do: "put", ...record }], revision),
        ),
      )
      expectSame("answers", [...answers].sort(), ["applied", "stale"])
      const { records } = await storage.read("all")
      expectSame("records", records, [answers[0] === "applied" ? EVENT : TASK])
    },
  },
  {
    name: "reads what was written just before, when nobody waited for the write",
    run: async ({ storage }) => {
      const before = await storage.read([])
      const written = storage.apply([{ do: "put", ...EVENT }], before.revision)
      const after = await storage.read("all")
      expectSame("records", after.records, [EVENT])
      if (after.revision === before.revision)
        throw new Error("revision: the same after a write")
      expectSame("apply", await written, "applied")
    },
  },
  {
    name: "keeps two edits saved at the same moment",
    run: async ({ storage, save }) => {
      await apply(storage, { do: "remember", memory: MEMORY })
      await Promise.all([
        save([{ do: "create", ...EVENT }]),
        save([{ do: "create", ...TASK }]),
      ])
      const { records, queue } = await storage.read("all")
      expectSame("records", byRecord(records), [EVENT, TASK])
      expectSame(
        "queue",
        byRecord(queue).map(({ record }) => record),
        [EVENT.record, TASK.record],
      )
    },
  },
  {
    name: "queues nothing on a device without an account",
    run: async ({ storage, save }) => {
      await save([{ do: "create", ...EVENT }])
      expectSame("queue", await readQueue(storage), [])
    },
  },
  {
    name: "queues a new item as one row, and a later edit as its own",
    run: async ({ storage, save }) => {
      await apply(storage, { do: "remember", memory: MEMORY })
      await save([{ do: "create", ...EVENT }])
      const [created, ...others] = await readQueue(storage)
      if (!created) throw new Error("The creation is not in the queue")
      expectSame("other rows", others, [])
      expectSame(
        "row",
        { ...created, fields: [...created.fields].sort() },
        {
          kind: EVENT.kind,
          record: EVENT.record,
          id: created.id,
          action: "create",
          fields: Object.keys(EVENT.fields).sort(),
          at: created.at,
          seen: MEMORY.position,
          replaces: [],
          accepted: null,
          refused: [],
        },
      )
      expectSame("at", typeof created.at, "string")
      const { kind, record } = EVENT
      await save([{ do: "change", kind, record, fields: { title: "Médecin" } }])
      const [first, second, ...rest] = await readQueue(storage)
      expectSame("the creation", first, created)
      expectSame("rows after it", rest, [])
      expectSame("fields", second?.fields, ["title"])
      expectSame("replaces", second?.replaces, [])
      expectSame("records", (await storage.read("all")).records, [
        { ...EVENT, fields: { ...EVENT.fields, title: "Médecin" } },
      ])
      expectSame("a new id", second?.id === created.id, false)
    },
  },
  {
    name: "queues one row for each field, and replaces the one that waits",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "queue", row: ROW },
      )
      const { kind, record } = EVENT
      const fields = { title: "Médecin", location: "Gare" }
      await save([{ do: "change", kind, record, fields }])
      const { queue, records } = await storage.read("all")
      expectSame("records", records, [
        { ...EVENT, fields: { ...EVENT.fields, ...fields } },
      ])
      expectSame("rows", queue.map((row) => row.fields.join()).sort(), [
        "location",
        "title",
      ])
      const title = queue.find((row) => row.fields[0] === "title")
      expectSame("replaces", title?.replaces, [...ROW.replaces, ROW.id])
      expectSame("a new id", title?.id === ROW.id, false)
    },
  },
  {
    name: "tells what the device makes from what the student types in it",
    run: async ({ storage, save }) => {
      await apply(storage, { do: "remember", memory: MEMORY })
      const { kind, record } = EVENT
      const fields = { title: "Médecin" }
      await save([
        { do: "create", ...EVENT, isRepair: true },
        { do: "change", kind, record, fields },
      ])
      const { queue, records } = await storage.read("all")
      expectSame("records", records, [
        { ...EVENT, fields: { ...EVENT.fields, ...fields } },
      ])
      expectSame("rows", toTimes(queue), [
        ["create", Object.keys(EVENT.fields).sort().join(), "none"],
        ["set", "title", "typed"],
      ])
    },
  },
  {
    name: "gives no time to a value that the device changes by itself",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
      )
      const { kind, record } = EVENT
      const [repaired, typed] = [{ title: "Médecin" }, { location: "Gare" }]
      await save([
        { do: "change", kind, record, fields: repaired, isRepair: true },
        { do: "change", kind, record, fields: typed },
      ])
      const { queue, records } = await storage.read("all")
      expectSame("records", records, [
        { ...EVENT, fields: { ...EVENT.fields, ...repaired, ...typed } },
      ])
      expectSame("rows", toTimes(queue), [
        ["set", "title", "none"],
        ["set", "location", "typed"],
      ])
    },
  },
  {
    name: "makes nothing by itself under the id of an item whose deletion waits",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "put", ...TASK },
      )
      const { kind, record } = EVENT
      await save([{ do: "delete", kind, record }])
      const before = await storage.read("all")
      const other = {
        ...EVENT,
        record: "33333333-3333-4333-8333-333333333333",
      }
      const made = { do: "create", ...EVENT, isRepair: true } as const
      const isRefused = await hasFailed(() =>
        save([{ do: "create", ...other }, made]),
      )
      expectSame("refused", isRefused, true)
      const after = await storage.read("all")
      expectSame("rows", after.queue, before.queue)
      expectSame("records", after.records, before.records)
    },
  },
  {
    name: "saves every edit of one action, in order, with its rows",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "put", ...OTHER_TASK },
      )
      const { kind, record } = EVENT
      await save([
        { do: "create", ...TASK },
        { do: "change", kind, record, fields: { title: "Médecin" } },
        { do: "delete", kind: OTHER_TASK.kind, record: OTHER_TASK.record },
      ])
      const { queue, records } = await storage.read("all")
      expectSame("records", byRecord(records), [
        { ...EVENT, fields: { ...EVENT.fields, title: "Médecin" } },
        TASK,
      ])
      expectSame(
        "rows",
        queue.map((row) => [row.record, row.action]),
        [
          [TASK.record, "create"],
          [EVENT.record, "set"],
          [OTHER_TASK.record, "delete"],
        ],
      )
    },
  },
  {
    name: "queues an edit made after a refusal in place of the refused one",
    run: async ({ storage, save }) => {
      const refused = [{ field: "title", reason: "too_long" as const }]
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "queue", row: { ...ROW, refused } },
      )
      const { kind, record } = EVENT
      await save([{ do: "change", kind, record, fields: { title: "Médecin" } }])
      expectSame("not sent", getNotInAccount(await readQueue(storage)), {
        waiting: [{ kind, record }],
        refused: [],
        count: 1,
      })
    },
  },
  {
    name: "queues the edits made after signing out with keep, not the deletions",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: { ...MEMORY, status: "kept" } },
        { do: "put", ...EVENT },
        { do: "put", ...TASK },
      )
      const { kind, record } = EVENT
      await save([{ do: "change", kind, record, fields: { title: "Médecin" } }])
      await save([{ do: "delete", kind: TASK.kind, record: TASK.record }])
      const { queue, records } = await storage.read("all")
      expectSame("records", records, [
        { ...EVENT, fields: { ...EVENT.fields, title: "Médecin" } },
      ])
      expectSame(
        "rows",
        queue.map((row) => [row.record, row.action, row.fields]),
        [[EVENT.record, "set", ["title"]]],
      )
    },
  },
  {
    name: "deletes an event with its tasks, in one row that replaces theirs",
    run: async ({ storage, save }) => {
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "put", ...TASK },
        { do: "queue", row: ROW },
        { do: "queue", row: TASK_ROW },
      )
      const { kind, record } = EVENT
      await save([{ do: "delete", kind, record }])
      const { queue, records } = await storage.read("all")
      expectSame("records", records, [])
      expectSame(
        "rows",
        queue.map((row) => [row.record, row.action]),
        [[EVENT.record, "delete"]],
      )
      expectSame(
        "replaces",
        queue[0] && [...queue[0].replaces].sort(),
        [...ROW.replaces, ROW.id, TASK_ROW.id].sort(),
      )
    },
  },
  {
    name: "turns the open offer of a task into the one of its event, deleted here",
    run: async ({ storage, save, failQueueWrites }) => {
      const offered = { ...OFFER, ...OTHER_TASK, tasks: [] }
      const elsewhere: OfferedText = {
        ...offered,
        record: "77777777-7777-4777-8777-777777777777",
        fields: { ...TASK.fields, owner: { personalEvent: "another" } },
      }
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "put", ...EVENT },
        { do: "put", ...TASK },
        { do: "offer", offer: offered },
        { do: "offer", offer: elsewhere },
      )
      const { kind, record } = EVENT
      const deletion = () => save([{ do: "delete", kind, record }])
      await failQueueWrites(true)
      expectSame("rejected", await hasFailed(deletion), true)
      await failQueueWrites(false)
      expectSame("offers", byRecord((await storage.read([])).offers), [
        offered,
        elsewhere,
      ])
      await deletion()
      const { records, offers } = await storage.read("all")
      expectSame("records", records, [])
      const [event, other, ...rest] = byRecord(offers)
      expectSame("the other event", [other, ...rest], [elsewhere])
      expectSame(
        "the event",
        { ...event, tasks: byRecord(event?.tasks ?? []) },
        {
          ...EVENT,
          tasks: [TASK, OTHER_TASK],
          deletedHere: true,
          offeredAt: event?.offeredAt,
          closed: false,
          restored: false,
        },
      )
    },
  },
  {
    name: "tells apart two kinds with the same id",
    run: async ({ storage, save }) => {
      const event = { ...EVENT, record: TASK.record }
      const offer = { ...OFFER, record: TASK.record, tasks: [] }
      const other = { ...offer, kind: TASK.kind, fields: TASK.fields }
      await apply(
        storage,
        { do: "put", ...event },
        { do: "put", ...TASK },
        { do: "offer", offer },
        { do: "offer", offer: other },
        {
          do: "hold",
          download: DOWNLOAD,
          records: [
            { ...event, version: 3 },
            { ...TASK, version: 4 },
          ],
        },
      )
      expectSame("one", (await storage.read([TASK])).records, [TASK])
      expectSame("downloaded", (await storage.readDownload()).length, 2)
      await apply(
        storage,
        { do: "remove", ...TASK },
        { do: "dropOffer", offer: other },
      )
      const { records, offers } = await storage.read("all")
      expectSame("records", records, [event])
      expectSame("offers", offers, [offer])
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "queue", row: TASK_ROW },
      )
      const { kind, record } = event
      await save([{ do: "change", kind, record, fields: { title: "Médecin" } }])
      const [task, ...others] = await readQueue(storage)
      expectSame("the row of the task", task, TASK_ROW)
      expectSame(
        "the row of the event",
        others.map((row) => [row.kind, row.replaces]),
        [[EVENT.kind, []]],
      )
    },
  },
  {
    name: "holds a download beside the data",
    run: async ({ storage }) => {
      const page = [
        { ...EVENT, version: 3 },
        { kind: "task", record: "old", version: 9, deleted: true as const },
      ]
      await apply(
        storage,
        { do: "put", ...TASK },
        { do: "hold", download: DOWNLOAD, records: page },
      )
      const last = { ...DOWNLOAD, position: 12, count: 2 }
      const changed = { ...EVENT, version: 12, fields: { title: "Médecin" } }
      await apply(storage, { do: "hold", download: last, records: [changed] })
      const { download, records } = await storage.read("all")
      expectSame("download", download, last)
      expectSame("records", records, [TASK])
      expectSame(
        "downloaded",
        byRecord(await storage.readDownload()),
        byRecord([changed, ...page.slice(1)]),
      )
      await apply(storage, { do: "erase", parts: ["download"] })
      expectSame("download", (await storage.read([])).download, null)
      expectSame("downloaded", await storage.readDownload(), [])
    },
  },
  {
    name: "starts a download again when the epoch changed in the middle",
    run: async ({ storage }) => {
      await apply(storage, {
        do: "hold",
        download: DOWNLOAD,
        records: [{ ...EVENT, version: 3 }],
      })
      const restarted = { ...DOWNLOAD, epoch: "another", position: 2 }
      const page = [{ ...TASK, version: 2 }]
      await apply(
        storage,
        { do: "erase", parts: ["download"] },
        { do: "hold", download: restarted, records: page },
      )
      expectSame("download", (await storage.read([])).download, restarted)
      expectSame("downloaded", await storage.readDownload(), page)
    },
  },
  {
    name: "saves the text to offer back with the deletion",
    run: async ({ storage }) => {
      await apply(storage, { do: "put", ...EVENT })
      await apply(
        storage,
        { do: "remove", ...EVENT },
        { do: "offer", offer: OFFER },
      )
      const { records, offers } = await storage.read("all")
      expectSame("records", records, [])
      expectSame("offers", offers, [OFFER])
      const closed = { ...OFFER, closed: true }
      await apply(storage, { do: "offer", offer: closed })
      expectSame("offers", (await storage.read([])).offers, [closed])
      await apply(storage, { do: "dropOffer", offer: OFFER })
      expectSame("offers", (await storage.read([])).offers, [])
    },
  },
  {
    name: "remembers that a line was restored, then that it is not any more",
    run: async ({ storage }) => {
      const restored = { ...OFFER, closed: true, restored: true }
      for (const offer of [OFFER, restored, { ...restored, restored: false }]) {
        await apply(storage, { do: "offer", offer })
        expectSame("offers", (await storage.read([])).offers, [offer])
      }
    },
  },
  {
    name: "moves a merged calendar to the id that stays",
    run: async ({ storage }) => {
      const [first, second] = [calendar("a", "1"), calendar("b", "2")]
      await apply(storage, { do: "put", ...first }, { do: "put", ...second })
      await apply(storage, { do: "moveCalendar", from: "b", to: "a" })
      expectSame("both", (await storage.read("all")).records, [first])
      await apply(storage, { do: "moveCalendar", from: "a", to: "c" })
      expectSame("one", (await storage.read("all")).records, [
        { ...first, record: "c" },
      ])
      await apply(storage, {
        do: "put",
        kind: "calendar",
        record: "c",
        fields: {},
        calendar: null,
      })
      expectSame("no longer exists", (await storage.read("all")).records, [
        { ...first, record: "c", calendar: null },
      ])
    },
  },
  {
    name: "puts another calendar behind the same subscription",
    run: async ({ storage }) => {
      const [first, other] = [calendar("a", "1"), calendar("a", "2")]
      await apply(storage, { do: "put", ...first })
      await apply(storage, { do: "put", ...other, fields: { visible: false } })
      expectSame("one subscription", (await storage.read("all")).records, [
        {
          ...first,
          fields: { ...first.fields, visible: false },
          calendar: other.calendar,
        },
      ])
    },
  },
  {
    name: "sets the data aside, and puts it back in place of the rest",
    run: async ({ storage }) => {
      const savedAt = "2026-03-12T07:30:00.000Z"
      await apply(storage, { do: "put", ...EVENT })
      await apply(
        storage,
        { do: "setAside", savedAt },
        { do: "erase", parts: ["records"] },
        { do: "put", ...TASK },
        { do: "queue", row: ROW },
        { do: "remember", memory: MEMORY },
        { do: "offer", offer: OFFER },
      )
      const joined = await storage.read("all")
      expectSame("setAside", joined.setAside, { savedAt })
      expectSame("records", joined.records, [TASK])
      await apply(storage, { do: "putBack" })
      const { revision: _, ...rest } = await storage.read("all")
      expectSame("read", rest, {
        memory: null,
        queue: [],
        records: [EVENT],
        download: null,
        offers: [],
        setAside: null,
      })
    },
  },
  {
    name: "erases the parts named, and only them",
    run: async ({ storage }) => {
      await apply(
        storage,
        { do: "put", ...EVENT },
        { do: "queue", row: ROW },
        { do: "remember", memory: MEMORY },
        { do: "hold", download: DOWNLOAD, records: [] },
        { do: "offer", offer: OFFER },
        { do: "setAside", savedAt: "2026-03-12T07:30:00.000Z" },
      )
      await apply(storage, { do: "erase", parts: ["memory", "queue"] })
      const kept = await storage.read("all")
      expectSame("memory", kept.memory, null)
      expectSame("queue", kept.queue, [])
      expectSame("records", kept.records, [EVENT])
      expectSame("offers", kept.offers, [OFFER])
      await apply(storage, {
        do: "erase",
        parts: ["records", "download", "offers", "setAside"],
      })
      const { revision: _, ...rest } = await storage.read("all")
      expectSame("read", rest, {
        memory: null,
        queue: [],
        records: [],
        download: null,
        offers: [],
        setAside: null,
      })
    },
  },
  {
    name: "finds everything again once reopened, when it keeps anything",
    run: async ({ storage, save, reopen }) => {
      if (storage.keeps !== "device") return
      if (!reopen) throw new Error("This storage needs a way to reopen it")
      await apply(
        storage,
        { do: "remember", memory: MEMORY },
        { do: "queue", row: ROW },
        {
          do: "hold",
          download: DOWNLOAD,
          records: [{ ...TASK, version: 4 }],
        },
        { do: "offer", offer: OFFER },
        { do: "setAside", savedAt: "2026-03-12T07:30:00.000Z" },
      )
      await save([{ do: "create", ...EVENT }])
      const { revision: _, ...before } = await storage.read("all")
      const downloaded = await storage.readDownload()
      const reopened = await reopen()
      const { revision: __, ...after } = await reopened.read("all")
      expectSame("read", after, before)
      expectSame("downloaded", await reopened.readDownload(), downloaded)
      await apply(reopened, { do: "put", ...TASK })
      expectSame("records", byRecord((await reopened.read("all")).records), [
        EVENT,
        TASK,
      ])
    },
  },
]
