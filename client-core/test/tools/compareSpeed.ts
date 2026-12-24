import { compare } from "../../src/sync/comparison"
import type {
  AnyRecord,
  ComparisonInput,
  Fields,
  LocalRecord,
  SyncMemory,
} from "../../src/sync/contract"

// Processor time of one comparison of 10,000 items, more than any student has. It
// runs at one go on a phone, so it must not freeze the screen. `node --jitless` before
// the same command is close to the engine of a phone, which compiles nothing.

const EVENTS = 3000
const TASKS = 5000
const SUBJECTS = 1000
const MARKS = 1000
const RUNS = Number(process.argv[3] ?? 5)
const NOW = "2026-10-04T09:12:31Z"

const uuid = (letter: string, rank: number) =>
  `${letter.repeat(8)}-0000-4000-8000-${String(rank).padStart(12, "0")}`

type Texts = (rank: number) => string

/** `other` gives new ids to the events and the tasks. */
function makeData(text: Texts, other = false): LocalRecord[] {
  const [event, task] = other ? ["b", "c"] : ["e", "a"]
  const many = (
    count: number,
    make: (rank: number) => LocalRecord,
  ): LocalRecord[] => Array.from({ length: count }, (_, rank) => make(rank))
  return [
    ...many(SUBJECTS, (rank) => ({
      kind: "subject",
      record: `subject-${rank}`,
      fields: { rawTitle: `INF${rank}`, color: "#2F6FED", note: text(rank) },
    })),
    ...many(MARKS, (rank) => ({
      kind: "classMark",
      record: `mark-${rank}`,
      fields: { class: { uid: `ADE${rank}` }, hidden: true },
    })),
    ...many(EVENTS, (rank) => ({
      kind: "personalEvent",
      record: uuid(event, rank),
      fields: {
        title: `Révision ${rank}`,
        color: "#2F6FED",
        time: {
          startsAt: new Date(
            Date.UTC(2026, 8, 1) + rank * 3_600_000,
          ).toISOString(),
          endsAt: new Date(
            Date.UTC(2026, 8, 1) + rank * 3_600_000 + 1,
          ).toISOString(),
        },
        description: text(rank),
      },
    })),
    ...many(TASKS, (rank) => ({
      kind: "task",
      record: uuid(task, rank),
      fields: {
        owner:
          rank % 2 === 0
            ? { personalEvent: uuid(event, rank % EVENTS) }
            : { class: { uid: `ADE${rank}` } },
        text: text(rank),
        done: rank % 3 === 0,
        position: `V${String(rank).padStart(6, "0")}V`,
      },
    })),
  ]
}

const inAccount = (records: readonly LocalRecord[]): AnyRecord[] =>
  records.map((item) => ({ ...item, version: 20 }))
const asDeleted = (records: readonly LocalRecord[]): AnyRecord[] =>
  records.map(({ kind, record, fields }) => ({
    kind,
    record,
    version: 20,
    deleted: true,
    discarded: fields,
  }))
const change = (records: LocalRecord[], fields: Fields): LocalRecord[] =>
  records.map((item) =>
    item.kind === "personalEvent"
      ? { ...item, fields: { ...item.fields, ...fields } }
      : item,
  )

const memory: SyncMemory = {
  status: "on",
  account: "account",
  person: "person",
  server: "https://api.example",
  epoch: "first",
  position: 70,
  restores: [],
  format: 1,
  lastSyncAt: null,
  stopped: null,
  lastError: null,
  countDifference: null,
}

const first = makeData((rank) => `Texte ${rank}`)
const second = makeData((rank) => `Autre ${rank}`)
const ONE_MOMENT = {
  title: "Révision",
  time: { startsAt: NOW, endsAt: NOW },
}

const SCENARIOS: Record<
  string,
  [LocalRecord[], AnyRecord[], SyncMemory | null]
> = {
  "nothing changed": [first, inAccount(first), memory],
  "restore: every text goes back": [first, inAccount(second), memory],
  "restore: the server lost everything": [first, [], memory],
  "joining an empty account": [first, [], null],
  "joining: every text differs": [first, inAccount(second), null],
  "joining: every event under another id": [
    first,
    inAccount(makeData((rank) => `Texte ${rank}`, true)),
    null,
  ],
  "joining: 3,000 events at one moment": [
    change(first, ONE_MOMENT),
    inAccount(
      change(
        makeData((rank) => `Autre ${rank}`, true),
        ONE_MOMENT,
      ),
    ),
    null,
  ],
  "joining: everything was deleted": [
    first,
    asDeleted(makeData((rank) => `Autre ${rank}`)),
    null,
  ],
}

const rows: Record<string, Record<string, number>> = {}
for (const [name, [records, downloaded, known]] of Object.entries(SCENARIOS)) {
  let ids = 0
  const input: ComparisonInput = {
    device: {
      revision: 1,
      memory: known,
      queue: [],
      records,
      download: null,
      offers: [],
      setAside: null,
    },
    download: {
      account: "account",
      epoch: "second",
      position: 60,
      restores: [{ epoch: "first", position: 50 }],
      count: downloaded.length,
    },
    downloaded,
    account: "open",
    person: "person",
    calendarMatches: [],
    now: NOW,
    newId: () => `new-${(ids += 1)}`,
  }
  const times = Array.from({ length: RUNS }, () => {
    const start = process.cpuUsage()
    compare(input)
    return process.cpuUsage(start).user / 1000
  }).toSorted((a, b) => a - b)
  rows[name] = {
    items: records.length,
    operations: compare(input).add.length,
    "median ms": Math.round(times[Math.floor(RUNS / 2)] ?? 0),
    "longest ms": Math.round(times.at(-1) ?? 0),
  }
}
console.table(rows)
