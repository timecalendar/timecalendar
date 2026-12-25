/** @jest-environment ./jest/node-environment.js */
import type {
  Fields,
  SyncClient,
  SyncNetwork,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"

// eslint-disable-next-line no-restricted-imports -- a file of the tests of client-core, which its package does not export
import { createModel } from "../../../client-core/test/sync/simulator/server"
import { readRecord, syncStorage, writeStudentEdits } from "./index"
import { runMigrations } from "./migrate"

// An event with a task, and a subject, on this phone and in an account. The version before
// does not know where an event is, nor the note of a subject, nor that a task is done. The
// ids of the event and the task can have blanks, as the old app gave them. Then the phone is
// updated, once, and the student goes on: types here and elsewhere, resets, deletes and
// takes it back, signs out and in, opens the app again, on a disk that is full at times.
// The test knows what was typed, on each side, and when. One rule then: the last one typed
// stays, on the screen, for the sync and in the account.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const SEEDS = 40
const STEPS = 20
/** Those of a copy that is put back, before the ones that give a value its column. */
const WRITES_TO_PUT_BACK = 23

const FIRST_DAY = Date.parse("2027-01-10T08:00:00Z")
const MINUTE = 60 * 1000
const STUDENT = IDENTITIES.google
type Kind = "personalEvent" | "subject" | "task"

/** Few of them: the last value is often the one of a column left behind. */
const VALUES = ["B12", "C3", null]

/** The item of each, and whether the version before knew it. */
const FIELDS: Readonly<
  Record<
    "location" | "description" | "note" | "title" | "done" | "text",
    { kind: Kind; isLearned: boolean; values: readonly Fields[string][] }
  >
> = {
  location: { kind: "personalEvent", isLearned: true, values: VALUES },
  description: { kind: "personalEvent", isLearned: false, values: VALUES },
  note: { kind: "subject", isLearned: true, values: VALUES },
  title: { kind: "subject", isLearned: false, values: VALUES },
  done: { kind: "task", isLearned: true, values: [true, false] },
  text: { kind: "task", isLearned: false, values: ["Carte", "Stylo"] },
}
type Field = keyof typeof FIELDS
const NAMES = Object.keys(FIELDS) as Field[]
const namesOf = (kind: string) =>
  NAMES.filter((field) => FIELDS[field].kind === kind)

/** An account has the id of a task as it is, and the one of an event without them. */
const BLANKS = [
  (id: string) => id,
  (id: string) => ` ${id} `,
  (id: string) => `\u00a0${id}`,
  (id: string) => `${id}\t`,
]

type Typed = { readonly value: Fields[string]; readonly at: number }
type Side = Readonly<Record<Field, Typed>>
const NOTHING: Typed = { value: null, at: 0 }
const EMPTY: Side = {
  location: NOTHING,
  description: NOTHING,
  note: NOTHING,
  title: NOTHING,
  done: NOTHING,
  text: NOTHING,
}

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})

/** The same numbers for the same seed. */
function createRandom(seed: number) {
  let value = seed
  return (count: number) => {
    value = (value + 0x6d2b79f5) | 0
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count
  }
}

const isEqual = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other)

/** The server of these tests never refuses a request. */
function read<T>(given: { answer: T } | { error: string }): T {
  if ("error" in given) throw new Error(`The server says ${given.error}`)
  return given.answer
}

/** Plays one phone. Returns what happened, to see that the hard moments were reached. */
async function play(seed: number): Promise<Set<string>> {
  const random = createRandom(seed)
  const pick = <T>(list: readonly T[]) => list[random(list.length)]!
  const seen = new Set<string>()
  const history: string[] = [`seed ${seed}`]
  const wrong: string[] = []
  let now = FIRST_DAY
  clearAppDatabase(database)

  /** An event that comes back after its deletion has another id. */
  const ids = {
    personalEvent: "event-1",
    subject: "anglais",
    task: pick(BLANKS)("task-1"),
  }
  const importedId = pick(BLANKS)(ids.personalEvent)
  const refOf = (kind: Kind) => ({ kind, record: ids[kind] })
  let inAccount: Side = { ...EMPTY, text: { value: "Carte", at: now } }
  let inBackup = inAccount
  let here = EMPTY
  /** The copy of this phone that [Do not add] sets aside. */
  let aside: Side | null = null

  // --- The account -----------------------------------------------------------

  const { person } = STUDENT
  const model = createModel({
    now: () => now,
    newId: () => crypto.randomUUID(),
    pageSize: 500,
  })
  const account = read(model.startAccount(person, { person })).account!.id
  const typeElsewhere = (kind: Kind, set: Fields) => {
    const { epoch, position } = model.getCourse(person)!
    const at = new Date(now).toISOString()
    const id = crypto.randomUUID()
    const change = { ...refOf(kind), id, seen: position, at, set }
    const request = { account, epoch, position, sentAt: at, format: 2 }
    read(model.sync(person, { ...request, changes: [change] }))
  }

  // --- The phone -------------------------------------------------------------

  let isUpdated = false
  let isSignedIn = false
  let client: SyncClient

  const network: SyncNetwork = {
    sync: async (request) => {
      for (const change of request.changes)
        for (const field of namesOf(change.kind)) {
          const fields: Fields = change.set ?? {}
          if (!(field in fields)) continue
          seen.add(change.at === null ? "sends a repair" : "sends an edit")
          if (!isEqual(fields[field], here[field].value))
            wrong.push(`${field} leaves as ${JSON.stringify(fields[field])}`)
        }
      return { status: "ok", answer: read(model.sync(person, request)) }
    },
    readAccount: async () => ({
      status: "ok",
      answer: read(model.readAccount(person)),
    }),
    startAccount: async (request) => ({
      status: "ok",
      answer: read(model.startAccount(person, request)),
    }),
    matchCalendars: async () => ({ status: "ok", answer: { matches: [] } }),
  }

  const open = async () => {
    client = createSyncClient({
      storage: syncStorage,
      network,
      platform: {
        now: () => now,
        newId: () => crypto.randomUUID(),
        random: () => 0.5,
      },
      server: "https://api.example.org",
      whenDeleted: "keepData",
      compare,
      format: isUpdated ? 2 : 1,
    })
    await client.start()
  }

  let isDiskFull = false
  // The second one: the driver undoes a transaction that SQLite has undone already.
  const isOfFullDisk = (error: unknown): boolean =>
    isDiskFull &&
    error instanceof Error &&
    (/disk is full|run the query 'rollback'/iu.test(error.message) ||
      isOfFullDisk(error.cause))

  /**
   * One of the writes fails. SQLite can then undo the transaction by itself. Whether the
   * work failed: for this reason only, any other error is a mistake of the app.
   */
  async function failsOnFullDisk(
    work: () => unknown,
    after = 0,
  ): Promise<boolean> {
    let left = after + random(4)
    const isUndone = random(2) === 0
    database.onExecute = (source) => {
      if (!/^\s*(?:insert|update|delete)/iu.test(source)) return
      left -= 1
      if (left !== -1) return
      if (isUndone && database.sqlite.isTransaction)
        database.sqlite.exec("ROLLBACK")
      isDiskFull = true
      throw new Error("database or disk is full")
    }
    try {
      await work()
      return false
    } catch (error) {
      if (!isOfFullDisk(error)) throw error
      return true
    } finally {
      database.onExecute = undefined
    }
  }

  const readScreen = (field: Field): unknown => {
    const { kind, record } = refOf(FIELDS[field].kind)
    const fields: Readonly<Record<string, unknown>> | undefined = readRecord(
      kind,
      record,
    )
    return fields?.[field] ?? null
  }
  const readEngine = async (): Promise<Fields> => {
    const { records } = await syncStorage.read([
      refOf("personalEvent"),
      refOf("subject"),
      refOf("task"),
    ])
    return Object.fromEntries(
      records.flatMap(({ kind, fields }) =>
        namesOf(kind).map((field) => [field, fields[field] ?? null]),
      ),
    )
  }
  /** The names that are in a copy, beside their column. */
  const readCopied = () => {
    const rows = database.sqlite
      .prepare("SELECT kind, record, fields FROM sync_unknown")
      .all()
    return NAMES.filter((field) =>
      rows.some(
        ({ kind, record, fields }) =>
          kind === FIELDS[field].kind &&
          record === ids[FIELDS[field].kind] &&
          field in JSON.parse(String(fields)),
      ),
    )
  }
  /** Copied, though it has a column: a full disk alone can leave it there. */
  const readWaiting = () => (isUpdated ? readCopied() : [])
  const expectPlaced = (fields: readonly Field[]) => {
    const left = readWaiting().filter((field) => fields.includes(field))
    expect([history, left]).toEqual([history, []])
  }

  const receive = (field: Field, value: Fields[string]) => {
    typeElsewhere(FIELDS[field].kind, { [field]: value })
    inAccount = { ...inAccount, [field]: { value, at: now } }
  }
  const setHere = (values: Partial<Record<Field, Fields[string]>>) => {
    for (const field of NAMES) {
      const value = values[field]
      if (value !== undefined && !isEqual(value, here[field].value))
        here = { ...here, [field]: { value, at: now } }
    }
  }
  /** An edit of an item. Whatever waited for it has its place then. */
  const edit = (kind: Kind, moment: string, work: () => void) => {
    const wasWaiting = readWaiting().some((field) =>
      namesOf(kind).includes(field),
    )
    work()
    expectPlaced(namesOf(kind))
    if (wasWaiting) seen.add(`${moment} over a copy`)
  }
  const type = () => {
    const field = pick(
      NAMES.filter((name) => isUpdated || !FIELDS[name].isLearned),
    )
    // A form does not give a value that it already shows.
    const shown = readScreen(field)
    const { values } = FIELDS[field]
    const value = pick(values.filter((one) => !isEqual(one, shown)))
    const { kind, record } = refOf(FIELDS[field].kind)
    const fields: object = { [field]: value }
    const wasWaiting = readWaiting().includes(field)
    edit(kind, "types", () =>
      writeStudentEdits([{ do: "change", kind, record, fields }], {
        now: new Date(now),
      }),
    )
    if (wasWaiting) seen.add("types the copied field")
    setHere(fields)
  }
  /** Both sides then have the last one typed. */
  const meet = () => {
    const last = (field: Field) =>
      here[field].at >= inAccount[field].at ? here[field] : inAccount[field]
    here = {
      location: last("location"),
      description: last("description"),
      note: last("note"),
      title: last("title"),
      done: last("done"),
      text: last("text"),
    }
    inAccount = here
  }

  const steps: Readonly<Record<string, () => Promise<void> | void>> = {
    "types elsewhere": () => {
      const field = pick(NAMES)
      receive(field, pick(FIELDS[field].values))
    },
    "types the learned fields elsewhere": () => {
      for (const field of NAMES)
        if (FIELDS[field].isLearned) receive(field, pick(FIELDS[field].values))
    },
    types: type,
    "types on a full disk": async () => {
      if (await failsOnFullDisk(type)) seen.add("cannot type")
    },
    "resets the subject": () => {
      // The version before knows no note, and leaves it.
      const known: { title: null; note?: null } = isUpdated
        ? { title: null, note: null }
        : { title: null }
      const fields = { ...known, color: null, emoji: null }
      edit("subject", "resets", () =>
        writeStudentEdits(
          [{ do: "change", ...refOf("subject"), kind: "subject", fields }],
          { now: new Date(now) },
        ),
      )
      setHere(known)
    },
    "deletes the event and takes it back": async () => {
      // Its task goes with it, and comes back.
      const moved = [...namesOf("personalEvent"), ...namesOf("task")]
      if (!isUpdated && readCopied().includes("location"))
        seen.add("takes back a field it does not know")
      const write = (edits: Parameters<typeof writeStudentEdits>[0]) =>
        writeStudentEdits(edits, { now: new Date(now) })
      const { kind, record } = refOf("personalEvent")
      edit("personalEvent", "deletes", () => {
        const { undo } = write([
          { do: "delete", kind: "personalEvent", record },
        ])
        const back = write(undo).records
        ids.personalEvent = back[0]!.record
        ids.task = back[1]!.record
      })
      expectPlaced(moved)
      // Put back as it was: nobody typed anything.
      if (ids[kind] === record) return
      // It is created again, with all that it has here, and the time of now.
      for (const field of moved)
        if (here[field] !== NOTHING)
          here = { ...here, [field]: { ...here[field], at: now } }
      // A deletion wins over what was typed elsewhere.
      for (const field of moved)
        inAccount = { ...inAccount, [field]: here[field] }
      await client.syncNow()
      meet()
      // No copy and no backup of before has this id.
      steps["backs the server up"]!()
      aside = null
    },
    syncs: async () => {
      if (!isSignedIn) return
      if (readWaiting().length > 0) seen.add("syncs with a copy")
      await client.syncNow()
      meet()
    },
    "opens the app": async () => {
      await runMigrations()
      await open()
      expectPlaced(NAMES)
    },
    "opens the app on a full disk": async () => {
      await failsOnFullDisk(runMigrations)
      await open()
      if (readWaiting().length > 0) seen.add("cannot place a copy")
    },
    "signs out": async () => {
      if (!isSignedIn) return
      await client.signOut("keep")
      isSignedIn = false
      seen.add("signs out")
    },
    "signs in": async () => {
      if (isSignedIn) return
      const before = here
      let isDeclined = false
      let step = await client.beginJoin(STUDENT)
      if (step.step === "ask") {
        isDeclined = random(2) === 0
        step = await client.answerJoin(isDeclined ? "doNotAdd" : "add")
      }
      if (step.step !== "done") throw new Error(JSON.stringify(step))
      isSignedIn = true
      const { setAside } = await syncStorage.read([])
      if (setAside?.savedAt === new Date(now).toISOString()) aside = before
      // The account can keep its value. The student chose that, or sees the difference.
      const isSaid = isDeclined || step.result.differences.length > 0
      const fields = await readEngine()
      for (const field of NAMES)
        if (!isEqual(fields[field] ?? null, here[field].value)) {
          if (here[field].at > inAccount[field].at && !isSaid)
            wrong.push(`${field} was replaced without a word`)
          here = { ...here, [field]: inAccount[field] }
        }
    },
    // As the joining of another account does, before it takes the place of the data.
    "sets a copy aside": async () => {
      const { revision } = await syncStorage.read([])
      const savedAt = new Date(now).toISOString()
      await syncStorage.apply([{ do: "setAside", savedAt }], revision)
      aside = here
    },
    "puts the copy back": async () => {
      if (!isSignedIn || !aside) return
      const { revision } = await client.prepareSignOut()
      meet()
      const putBack = () => client.putBack(revision)
      if (random(2) === 0) await putBack()
      else if (await failsOnFullDisk(putBack, pick([0, WRITES_TO_PUT_BACK]))) {
        seen.add("cannot put the copy back")
        await open()
        return
      }
      seen.add("puts the copy back")
      here = aside
      aside = null
      isSignedIn = false
      expectPlaced(NAMES)
    },
    "backs the server up": () => {
      model.backUp()
      inBackup = inAccount
    },
    "restores the server": () => {
      model.restore(0)
      if (!isEqual(inAccount, inBackup)) seen.add("loses edits of the server")
      inAccount = inBackup
    },
  }

  const check = async () => {
    const engine = await readEngine()
    const server = Object.fromEntries(
      model
        .read(person)
        .flatMap(({ kind, fields }) =>
          namesOf(kind).map((field) => [field, fields?.[field] ?? null]),
        ),
    )
    const copied = readCopied()
    const valuesOf = (get: (field: Field) => unknown) =>
      Object.fromEntries(NAMES.map((field) => [field, get(field) ?? null]))
    expect({
      history,
      wrong,
      phone: valuesOf((field) => engine[field]),
      account: valuesOf((field) => server[field]),
      screen: valuesOf((field) =>
        copied.includes(field) ? "copied" : readScreen(field),
      ),
    }).toEqual({
      history,
      wrong: [],
      phone: valuesOf((field) => here[field].value),
      account: valuesOf((field) => inAccount[field].value),
      screen: valuesOf((field) =>
        copied.includes(field) ? "copied" : here[field].value,
      ),
    })
  }
  const run = async (name: string) => {
    now += MINUTE
    jest.setSystemTime(now)
    history.push(name)
    isDiskFull = false
    await steps[name]!()
    // The start of the app tells its errors, and goes on.
    const reported = jest.mocked(recordUnknownError).mock.calls.splice(0)
    expect(reported.filter(([error]) => !isOfFullDisk(error))).toEqual([])
    await check()
  }
  const live = async (count: number) => {
    for (let step = 0; step < count; step += 1)
      await run(pick(Object.keys(steps)))
  }

  typeElsewhere("subject", { rawTitle: "Anglais" })
  typeElsewhere("personalEvent", {
    title: "Dentiste",
    color: "#112233",
    time: { startsAt: "2027-01-11T08:00:00Z", endsAt: "2027-01-11T10:00:00Z" },
  })
  typeElsewhere("task", {
    owner: { personalEvent: ids.personalEvent },
    text: inAccount.text.value!,
    position: "V",
  })
  model.backUp()
  const liveBefore = async () => {
    await run("opens the app")
    await run("signs in")
    // As the old app had them: the first write on the event cleans its id.
    database.runSync("UPDATE personal_events SET uid = ?", importedId)
    database.runSync("UPDATE checklist_items SET event_uid = ?", importedId)
    await live(random(STEPS))
    // What it receives last is a copy.
    await run("types the learned fields elsewhere")
    await run("signs in")
    await run("syncs")
    if (random(4) === 0) await run("deletes the event and takes it back")
    await run("sets a copy aside")
  }
  await withoutKnowing("personalEvent", "location", () =>
    withoutKnowing("subject", "note", () =>
      withoutKnowing("task", "done", liveBefore),
    ),
  )
  history.push("is updated")
  isUpdated = true
  if (random(4) === 0) await run("opens the app")
  else {
    await run("opens the app on a full disk")
    const next = [
      "types",
      "syncs",
      "resets the subject",
      "deletes the event and takes it back",
      "puts the copy back",
    ]
    await run(pick(next))
  }
  await live(STEPS)

  await run("opens the app")
  await run("signs in")
  await run("syncs")
  expect([history, here]).toEqual([history, inAccount])
  return seen
}

it("keeps the last value typed, on the screen, for the sync and in the account", async () => {
  jest.useFakeTimers()
  const seen = new Set<string>()
  for (let seed = 1; seed <= SEEDS; seed += 1)
    for (const moment of await play(seed)) seen.add(moment)
  // Each one really happened.
  expect([...seen].sort()).toEqual([
    "cannot place a copy",
    "cannot put the copy back",
    "cannot type",
    "deletes over a copy",
    "loses edits of the server",
    "puts the copy back",
    "resets over a copy",
    "sends a repair",
    "sends an edit",
    "signs out",
    "syncs with a copy",
    "takes back a field it does not know",
    "types over a copy",
    "types the copied field",
  ])
})
