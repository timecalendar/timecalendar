import type {
  Edit,
  LocalRecord,
  OfferedText,
  QueueRow,
  SyncMemory,
  SyncOperation,
  SyncStorage,
} from "../contract"

// What every storage must do. A test of the phone (Jest), of the website
// (Vitest) and of the storage in memory run the same list:
//
//   for (const { name, run } of STORAGE_CASES)
//     it(name, async () => run(await openStorage()))

export type StorageUnderTest = {
  /** Empty, and not shared with another case. */
  storage: SyncStorage
  /** The write function of the app, with the edits of one action. */
  save: (edits: readonly Edit[]) => Promise<void>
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
  items.toSorted((a, b) => (a.record < b.record ? -1 : 1))

/** Reads, then writes on what was read, as the engine does. */
async function apply(
  storage: SyncStorage,
  ...operations: readonly SyncOperation[]
) {
  const { revision } = await storage.read([])
  expectSame("apply", await storage.apply(operations, revision), "applied")
}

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
  typedHere: false,
  offeredAt: "2026-10-04T09:12:31.000Z",
  closed: false,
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
    name: "keeps the kinds and the fields of a newer version as they came",
    run: async ({ storage }) => {
      const newer = [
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
      let hasFailed = false
      try {
        await storage.apply(
          [
            { do: "remove", ...EVENT },
            { do: "offer", offer: OFFER },
            { do: "remember", memory: MEMORY },
            unknown,
          ],
          revision,
        )
      } catch {
        hasFailed = true
      }
      expectSame("rejected", hasFailed, true)
      const { revision: _, ...after } = await storage.read("all")
      expectSame("read", after, before)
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
]
