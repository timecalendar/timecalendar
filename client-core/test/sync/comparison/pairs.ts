import { isKnownKind, KINDS } from "../../../src/sync/contract"
import type {
  EventTime,
  Fields,
  Json,
  LocalRecord,
  QueueRow,
} from "../../../src/sync/contract"
import type { ServerState, StoredField, StoredRecord } from "../examples"
import {
  ACCOUNT,
  ENGLISH,
  EPOCH,
  id,
  INFO,
  INFO_AGAIN,
  INFO_OTHER_SCHOOL,
  MONDAY,
  NEXT_EPOCH,
  OLDEST_EPOCH,
} from "../examples/data"
import { account, BEFORE, type Device, memory } from "./helpers"

// Random pairs: a device, and an account it joins or that a restore sent back.
// Every text is written once, so that the test can look for it afterwards.

/** The same numbers for the same seed (mulberry32). */
export function createRandom(seed: number) {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
  const pick = <T>(list: readonly [T, ...T[]]): T =>
    list[Math.floor(next() * list.length)] ?? list[0]
  return { chance: (part: number) => next() < part, pick }
}
type Random = ReturnType<typeof createRandom>

const LATER = "2026-10-03T10:00:00Z"
const SLOTS = [1, 2, 3, 4]
const TIMES: readonly [EventTime, EventTime] = [
  { startsAt: "2026-10-20T13:00:00Z", endsAt: "2026-10-20T13:30:00Z" },
  { startsAt: "2026-10-21T13:00:00Z", endsAt: "2026-10-21T14:00:00Z" },
]

const TEXTS: Record<string, readonly string[]> = {
  subject: ["title", "note"],
  classMark: [],
  personalEvent: ["title", "location", "description"],
  task: ["text"],
  // A kind and fields that only a newer app knows.
  deck: ["front", "back"],
}
const NULLABLE = ["note", "location", "description"]
/** An event always has a title, and a task a text. */
const isRequired = (kind: string, name: string) =>
  isKnownKind(kind) &&
  (KINDS[kind].required as readonly string[]).includes(name)

const recordOf = (kind: string, slot: number) =>
  ({ personalEvent: id("e", slot), task: id("a", slot) })[kind] ??
  `${kind}-${slot}`

/** What a kind needs beside its texts. The same on both sides. */
function getFrame(random: Random, kind: string, slot: number): Fields {
  switch (kind) {
    case "subject":
      return { rawTitle: `Matière ${slot}` }
    case "classMark":
      return { class: { uid: `class-${slot}` }, hidden: true }
    case "personalEvent":
      return { color: "#2F6FED", time: random.pick(TIMES) }
    case "task":
      return {
        owner: random.chance(0.7)
          ? { personalEvent: id("e", random.pick([1, 2, 3])) }
          : { class: { uid: "class-1" } },
        done: false,
        position: random.pick(["V", "k", "z"]),
      }
    default:
      return {}
  }
}

export type Pair = {
  readonly device: Device
  readonly state: ServerState
  /** The last version that both went through, null when joining. */
  readonly common: number | null
  readonly isAhead: boolean
}

function createWriter(random: Random) {
  let count = 0
  return {
    /** A text nobody else wrote. */
    text: (name: string): Json =>
      NULLABLE.includes(name) && random.chance(0.15)
        ? null
        : `${name} ${(count += 1)}`,
  }
}

/** A phone or a website with its own data meets an account with some. */
export function createJoining(random: Random): Pair {
  const writer = createWriter(random)
  const records: LocalRecord[] = []
  const stored: StoredRecord[] = []
  let version = 10

  for (const kind of Object.keys(TEXTS))
    for (const slot of SLOTS) {
      const record = recordOf(kind, slot)
      const frame = getFrame(random, kind, slot)
      const write = (): Fields => ({
        ...frame,
        ...Object.fromEntries(
          (TEXTS[kind] ?? [])
            .filter(
              (name) => ["title", "text"].includes(name) || random.chance(0.6),
            )
            .map((name) => [name, writer.text(name)]),
        ),
      })
      const here = random.chance(0.6) ? write() : null
      if (here) records.push({ kind, record, fields: here })
      const isDeletable = kind === "personalEvent" || kind === "task"
      version += 1
      if (random.chance(0.15) && isDeletable)
        stored.push({
          kind,
          record,
          version,
          deleted: true,
          ...(random.chance(0.4) && { discarded: write() }),
        })
      else if (random.chance(0.6)) {
        // Typed twice: the same event under another id.
        const isTwin = kind === "personalEvent" && here && random.chance(0.5)
        const { description, ...rest } = here ?? {}
        const isDescribed = description !== undefined && random.chance(0.5)
        const fields = isTwin
          ? { ...rest, color: "#C0392B", ...(isDescribed && { description }) }
          : write()
        const other = isTwin ? id("e", slot + 10) : record
        stored.push(createStored(kind, other, fields, () => version))
      }
    }
  addCalendars(random, records, stored, ["same", "other", "merged", "none"])
  // Drawn last, so that the rest of a pair does not depend on it.
  const hasCopy = random.chance(0.4)
  const copied = { text: writer.text("text"), position: "V", done: false }
  return {
    device: {
      records,
      ...(hasCopy && {
        setAside: {
          savedAt: MONDAY,
          records: [{ kind: "task", record: id("a", 1), fields: copied }],
        },
      }),
    },
    state: account(version, withoutOrphans(stored)),
    common: null,
    isAhead: false,
  }
}

const createStored = (
  kind: string,
  record: string,
  fields: Fields,
  versionOf: (name: string) => number,
  typedOf: (name: string) => string = () => MONDAY,
): StoredRecord => {
  const all = Object.fromEntries(
    Object.entries(fields).map(([name, value]): [string, StoredField] => [
      name,
      { value, version: versionOf(name), typed: typedOf(name) },
    ]),
  )
  const versions = Object.values(all).map(({ version }) => version)
  return { kind, record, version: Math.max(...versions), fields: all }
}

/** The server never holds a task without its event. */
function withoutOrphans(stored: readonly StoredRecord[]): StoredRecord[] {
  const events = new Set(
    stored.flatMap((one) =>
      one.kind === "personalEvent" && "fields" in one ? [one.record] : [],
    ),
  )
  return stored.filter((one) => {
    if (!("fields" in one) || one.kind !== "task") return true
    const owner = one.fields["owner"]?.value as { personalEvent?: string }
    return !owner.personalEvent || events.has(owner.personalEvent)
  })
}

function addCalendars(
  random: Random,
  records: LocalRecord[],
  stored: StoredRecord[],
  places: readonly [string, ...string[]],
) {
  const onServer = [INFO, ENGLISH, INFO_OTHER_SCHOOL] as const
  onServer.forEach((calendar, index) => {
    const slot = index + 1
    const fields = (side: string): Fields => ({
      name: `${side} ${slot}`,
      visible: true,
      ...(random.chance(0.5) && { color: `#${side.length}0000${slot}` }),
    })
    if (random.chance(0.7))
      records.push({
        kind: "calendar",
        record: id("5", slot),
        fields: fields("Mon nom"),
        calendar,
      })
    const place = random.pick(places)
    if (place === "none") return
    const other = id("5", place === "same" ? slot : slot + 10)
    stored.push({
      ...createStored("calendar", other, fields("Autre nom"), () => 9),
      // Merged: imported a second time, so another calendar of the server.
      calendar:
        place === "merged" && calendar === INFO ? INFO_AGAIN.id : calendar.id,
    })
    if (place === "merged")
      stored.push({
        kind: "calendar",
        record: id("5", slot),
        version: 10,
        deleted: true,
        mergedInto: other,
      })
  })
}

type History = {
  epoch: string
  position: number
  /** The restores that the device knows, then those of the server. */
  seen: readonly [string, number][]
  server: readonly [string, number][]
  common: number
}

const HISTORIES: readonly [History, ...History[]] = [
  // One restore to 50. The device was before, at, or after it.
  { epoch: BEFORE, position: 40, seen: [], server: [[BEFORE, 50]], common: 40 },
  { epoch: BEFORE, position: 50, seen: [], server: [[BEFORE, 50]], common: 50 },
  { epoch: BEFORE, position: 70, seen: [], server: [[BEFORE, 50]], common: 50 },
  // Two restores missed.
  {
    epoch: OLDEST_EPOCH,
    position: 70,
    seen: [],
    server: [
      [OLDEST_EPOCH, 50],
      [BEFORE, 55],
    ],
    common: 50,
  },
  // One seen, then an older backup.
  {
    epoch: BEFORE,
    position: 70,
    seen: [[OLDEST_EPOCH, 45]],
    server: [[OLDEST_EPOCH, 30]],
    common: 30,
  },
  // Nothing in common.
  {
    epoch: NEXT_EPOCH,
    position: 70,
    seen: [],
    server: [[OLDEST_EPOCH, 50]],
    common: 0,
  },
  // No restore: a count that differs, or an update.
  { epoch: EPOCH, position: 60, seen: [], server: [], common: 100 },
]

/** A device of this account, after what happened to the server meanwhile. */
export function createResuming(random: Random): Pair {
  const history = random.pick(HISTORIES)
  const { common, epoch, position } = history
  const isRestored = epoch !== EPOCH
  const isAhead = isRestored && common > 0 && position > common
  const writer = createWriter(random)
  const records: LocalRecord[] = []
  const queue: QueueRow[] = []
  const stored: StoredRecord[] = []
  // Below the common point, and after it in the present epoch.
  const OLD = isRestored ? Math.max(common, 1) : position
  const NEW = 90
  const VERSION = 100

  const addRow = (
    { kind, record }: LocalRecord,
    fields: readonly string[],
    rest: Partial<QueueRow> = {},
  ) =>
    queue.push({
      kind,
      record,
      id: `row-${queue.length}`,
      action: "set",
      fields,
      at: random.pick([MONDAY, LATER]),
      seen: position,
      replaces: [],
      accepted: null,
      refused: [],
      ...rest,
    })

  for (const kind of Object.keys(TEXTS))
    for (const slot of SLOTS) {
      const record = recordOf(kind, slot)
      const frame = getFrame(random, kind, slot)
      const isDeletable = kind === "personalEvent" || kind === "task"
      const names = TEXTS[kind] ?? []
      const base: Fields = {
        ...frame,
        ...Object.fromEntries(names.map((name) => [name, writer.text(name)])),
      }
      const here: Record<string, Json> = { ...base }
      const there: Record<string, Json> = { ...base }
      const versions: Record<string, number> = {}
      const item = { kind, record, fields: here }
      const rowsBefore = queue.length

      const fate = random.pick([
        "both",
        "both",
        "both",
        "both",
        "lost",
        "waiting",
        "deleted",
        "deletedHere",
        "newThere",
      ])
      if (fate === "newThere") {
        stored.push(createStored(kind, record, there, () => NEW))
        continue
      }
      if (fate === "deletedHere") {
        if (!isDeletable) continue
        const isAccepted = random.chance(0.3)
        addRow(item, [], {
          action: "delete",
          accepted: isAccepted ? 95 : null,
          seen: position,
        })
        stored.push(createStored(kind, record, there, () => OLD))
        continue
      }
      records.push(item)
      if (fate === "waiting") {
        addRow(item, Object.keys(here), { action: "create" })
        continue
      }
      // Created after the backup, or on a server that lost everything.
      if (fate === "lost" && (isAhead || common === 0)) {
        const [name] = names
        if (name === undefined || random.chance(0.5)) continue
        here[name] = writer.text(name)
        const isAccepted = random.chance(0.3)
        addRow(item, [name], { accepted: isAccepted ? 95 : null })
        continue
      }

      for (const name of names) {
        const what = random.pick([
          "same",
          "same",
          "waiting",
          "accepted",
          "refused",
          "lost",
          "changedThere",
          "both",
          ...(isRequired(kind, name) ? [] : ["unsetThere", "unsetHere"]),
        ])
        const isNewThere = what === "changedThere" || what === "both"
        if (isNewThere || random.chance(0.1)) {
          there[name] = writer.text(name)
          versions[name] = NEW
        }
        // Accepted by the epoch that ended, or simply behind.
        if ((what === "lost" || what === "both") && (isAhead || common === 0))
          here[name] = writer.text(name)
        if (what === "unsetThere" && (isAhead || !isRestored || common === 0))
          delete there[name]
        if (what === "unsetHere") delete here[name]
        if (["waiting", "accepted", "refused"].includes(what)) {
          here[name] = writer.text(name)
          addRow(item, [name], {
            ...(what === "accepted" && { accepted: isRestored ? 95 : 105 }),
            ...(what === "refused" && {
              refused: [{ field: name, reason: "too_long" }],
            }),
          })
        }
      }
      if (fate === "deleted" && isDeletable) {
        const isSeen = random.chance(0.5)
        stored.push({
          kind,
          record,
          version: isSeen ? OLD : NEW,
          deleted: true,
          ...(random.chance(0.3) && { discarded: there }),
        })
        continue
      }
      if (kind === "deck" && queue.length > rowsBefore && random.chance(0.5))
        continue
      stored.push(
        createStored(
          kind,
          record,
          there,
          (name) => versions[name] ?? OLD,
          (name) =>
            versions[name] === NEW
              ? random.pick([MONDAY, LATER])
              : "2026-09-01T08:00:00Z",
        ),
      )
    }

  addCalendars(random, records, stored, ["same", "merged", "none"])

  // Deleting an event deletes its tasks with it.
  const eventsDeleted = queue
    .filter(({ action }) => action === "delete")
    .map(({ record }) => record)
  const isGone = ({ fields }: LocalRecord) => {
    const owner = fields["owner"] as { personalEvent?: string } | undefined
    return eventsDeleted.includes(owner?.personalEvent ?? "")
  }
  const gone = records.filter(isGone).map(({ record }) => record)

  const restores = (list: readonly (readonly [string, number])[]) =>
    list.map(([one, at]) => ({ epoch: one, position: at }))
  return {
    device: {
      records: records.filter((item) => !isGone(item)),
      queue: queue.filter(({ record }) => !gone.includes(record)),
      memory: memory({ epoch, position, restores: restores(history.seen) }),
    },
    state: account(VERSION, withoutOrphans(stored), {
      account: {
        id: ACCOUNT,
        epoch: EPOCH,
        version: VERSION,
        restores: restores(history.server),
      },
    }),
    common: isRestored ? common : VERSION,
    isAhead,
  }
}
