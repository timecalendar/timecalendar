/** @jest-environment ./jest/node-environment.js */
import {
  type AnyRecord,
  type Fields,
  PHONE_SYNC_FORMAT,
  type SyncClient,
  type SyncNetwork,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"

// eslint-disable-next-line no-restricted-imports -- a file of the tests of client-core, which its package does not export
import { createModel } from "../../../client-core/test/sync/simulator/server"
import { type StudentEdit, syncStorage, writeStudentEdits } from "./index"

// The undo of a deletion, with the real engine and the model of the server. The student
// can sign in or out between the two, and another device goes on typing. This version of
// the app does not know where an event is.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const MINUTE = 60 * 1000
const FIRST = Date.parse("2027-01-10T08:00:00Z")
const time = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}
const ref = { kind: "personalEvent", record: "event-1" } as const

function read<T>(given: { answer: T } | { error: string }): T {
  if ("error" in given) throw new Error(`The server says ${given.error}`)
  return given.answer
}

/** One phone, and two persons who each can have an account. */
async function openPhone() {
  let now = FIRST
  let person = IDENTITIES.google.person
  let whileHeld: (() => void) | undefined
  const model = createModel({
    now: () => now,
    newId: () => crypto.randomUUID(),
    pageSize: 500,
  })
  const network: SyncNetwork = {
    sync: async (request) => {
      const answer = read(model.sync(person, request))
      const work = whileHeld
      whileHeld = undefined
      work?.()
      return { status: "ok", answer }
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
  const client: SyncClient = createSyncClient({
    storage: syncStorage,
    network,
    platform: {
      now: () => now,
      newId: () => crypto.randomUUID(),
      random: () => 0.5,
    },
    server: "https://api.example.org",
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    compare,
  })
  await client.start()

  const wait = () => {
    now += MINUTE
  }
  const signIn = async (
    as = IDENTITIES.google.person,
    choice: "add" | "doNotAdd" = "add",
  ) => {
    wait()
    person = as
    let step = await client.beginJoin({ ...IDENTITIES.google, person })
    if (step.step === "ask") step = await client.answerJoin(choice)
    if (step.step !== "done") throw new Error(JSON.stringify(step))
    await client.syncNow()
  }
  const steps = {
    signIn,
    signInAsOther: () => signIn("other-person"),
    signOut: async () => {
      wait()
      await client.signOut("keep")
    },
  }
  return {
    ...steps,
    /** Signs in, and does this while the first answer of the account is held. */
    signInWhile: async (work: () => void) => {
      whileHeld = work
      await signIn()
      expect(whileHeld).toBeUndefined()
    },
    edit: (...edits: Parameters<typeof writeStudentEdits>[0]) => {
      wait()
      return writeStudentEdits(edits, { now: new Date(now) })
    },
    changeElsewhere: (
      what: { set: Fields } | { delete: true },
      item: { kind: string; record: string } = ref,
    ) => {
      wait()
      const { epoch, position } = model.getCourse(person)!
      const account = read(model.readAccount(person)).account!.id
      const at = new Date(now).toISOString()
      const change = {
        ...item,
        id: crypto.randomUUID(),
        seen: position,
        at,
        ...what,
      }
      const request = { account, epoch, position, sentAt: at, format: 1 }
      read(model.sync(person, { ...request, changes: [change] }))
    },
    /** What a list of items shows, with 1 for the id of before the deletion. */
    describe: (
      records: readonly Pick<AnyRecord, "kind" | "record" | "fields">[],
    ) =>
      records
        .map(({ kind, record, fields = {} }) => {
          const { title, location, text } = fields
          return [
            kind === "task" ? "task" : "event",
            /^(?:event|task)-\d$/u.test(record) ? "1" : "new",
            ...[title, location, text].filter((one) => one != null),
          ].join(" ")
        })
        .sort(),
    readAccount: () => model.read(person),
    backUp: () => model.backUp(),
    restore: () => expect(model.restore(0)).toBe(true),
    /** Puts back what the phone had before it joined, now without an account. */
    putBackCopy: async () => {
      wait()
      const { revision } = await syncStorage.read([])
      let step = await client.putBack(revision)
      if (step.step === "ask") step = await client.putBack(step.list.revision)
      expect(step.step).toBe("done")
      expect((await syncStorage.read([])).memory).toBeNull()
    },
    client,
  }
}
type Phone = Awaited<ReturnType<typeof openPhone>>
type Move = "signIn" | "signOut" | "signInAsOther"
type Played = Record<"onPhone" | "queued" | "inAccount" | "after", string[]>

async function play(
  phone: Phone,
  { before, between }: { before: readonly Move[]; between: readonly Move[] },
): Promise<Played> {
  phone.edit(
    {
      do: "create",
      ...ref,
      fields: { title: "Dentist", color: "#112233", time },
    },
    {
      do: "create",
      kind: "task",
      record: "task-1",
      fields: { owner: { personalEvent: "event-1" }, text: "Card" },
    },
  )
  if (before.length > 0) {
    await phone.signIn()
    phone.changeElsewhere({ set: { location: "B12" } })
    await phone.client.syncNow()
  }
  for (const move of before.slice(1)) await phone[move]()
  const { undo } = phone.edit({ do: "delete", ...ref })
  if (before.length > 0) {
    phone.changeElsewhere({ set: { title: "Newer" } })
    phone.changeElsewhere({ set: { location: "C3" } })
  }
  for (const move of between) await phone[move]()
  phone.edit(...undo)
  const { records, queue } = await syncStorage.read("all")
  const onPhone = phone.describe(records)
  const queued = queue.map(({ action, kind }) => `${action} ${kind}`)
  await phone.signIn(
    between.includes("signInAsOther") ? "other-person" : undefined,
  )
  const inAccount = phone.describe(phone.readAccount())
  const after = phone.describe((await syncStorage.read("all")).records)
  return { onPhone, queued, inAccount, after }
}

const [BACK, NEWER] = [
  ["event 1 Dentist B12", "task 1 Card"],
  ["event 1 Newer C3", "task 1 Card"],
]
/** Another title came back: the event of the student is beside it. */
const BOTH = ["event 1 Newer C3", "event new Dentist B12", "task 1 Card"]
const NEW = ["event new Dentist B12", "task new Card"]
/** What was never in this account, or came from another one. */
const NEW_VISIBLE = ["event new Dentist", "task new Card"]
const DELETION = "delete personalEvent"
const CREATIONS = ["create personalEvent", "create task"]

/**
 * What the student does before the deletion, and before its undo. Then the phone after
 * the undo, its queue, and the account after the next sign-in.
 */
const CASES: [string, Parameters<typeof play>[1], Omit<Played, "after">][] = [
  [
    "without an account",
    { before: [], between: [] },
    {
      onPhone: ["event 1 Dentist", "task 1 Card"],
      queued: [],
      inAccount: ["event 1 Dentist", "task 1 Card"],
    },
  ],
  [
    "without an account, then signed in",
    { before: [], between: ["signIn"] },
    { onPhone: NEW_VISIBLE, queued: CREATIONS, inAccount: NEW_VISIBLE },
  ],
  [
    "signed in",
    { before: ["signIn"], between: [] },
    { onPhone: NEW, queued: [DELETION, ...CREATIONS], inAccount: NEW },
  ],
  [
    "signed in, then signed out",
    { before: ["signIn"], between: ["signOut"] },
    { onPhone: NEW, queued: [DELETION, ...CREATIONS], inAccount: NEW },
  ],
  [
    "signed in, then signed out and in again",
    { before: ["signIn"], between: ["signOut", "signIn"] },
    { onPhone: NEW, queued: CREATIONS, inAccount: NEW },
  ],
  [
    "signed in, then in another account",
    { before: ["signIn"], between: ["signOut", "signInAsOther"] },
    { onPhone: NEW_VISIBLE, queued: CREATIONS, inAccount: NEW_VISIBLE },
  ],
  [
    "signed out",
    { before: ["signIn", "signOut"], between: [] },
    { onPhone: BACK, queued: [], inAccount: NEWER },
  ],
  [
    "signed out, then signed in again",
    { before: ["signIn", "signOut"], between: ["signIn"] },
    { onPhone: BOTH, queued: [CREATIONS[0]!], inAccount: BOTH },
  ],
  [
    "signed out, then signed in and out again",
    { before: ["signIn", "signOut"], between: ["signIn", "signOut"] },
    { onPhone: BOTH, queued: [CREATIONS[0]!], inAccount: BOTH },
  ],
  [
    "signed out, then in another account",
    { before: ["signIn", "signOut"], between: ["signInAsOther"] },
    { onPhone: NEW_VISIBLE, queued: CREATIONS, inAccount: NEW_VISIBLE },
  ],
]

it.each(CASES)("brings an event back: %s", async (_, moves, expected) => {
  await withoutKnowing("personalEvent", "location", async () => {
    const { after, ...played } = await play(await openPhone(), moves)
    expect(played).toEqual(expected)
    // The phone has what the account has.
    expect(after).toEqual(expected.inAccount)
  })
})

describe("an edit that waited when its event was deleted, signed out", () => {
  const typeAndUndo = async (isNewerElsewhere: boolean) => {
    const phone = await openPhone()
    phone.edit({
      do: "create",
      ...ref,
      fields: { title: "Dentist", color: "#112233", time },
    })
    await phone.signIn()
    await phone.signOut()
    if (!isNewerElsewhere)
      phone.changeElsewhere({ set: { title: "Elsewhere" } })
    phone.edit({ do: "change", ...ref, fields: { title: "Here" } })
    if (isNewerElsewhere) phone.changeElsewhere({ set: { title: "Elsewhere" } })
    phone.edit(...phone.edit({ do: "delete", ...ref }).undo)
    await phone.signIn()
    return phone.describe(phone.readAccount())
  }

  it("still wins over what was typed before it", async () => {
    expect(await typeAndUndo(false)).toEqual(["event 1 Here"])
  })
  it("still loses to what was typed after it", async () => {
    expect(await typeAndUndo(true)).toEqual(["event 1 Elsewhere"])
  })
})

it("makes a new item of what another device deleted meanwhile", async () => {
  const phone = await openPhone()
  phone.edit({
    do: "create",
    ...ref,
    fields: { title: "Dentist", color: "#112233", time },
  })
  await phone.signIn()
  await phone.signOut()
  const { undo } = phone.edit({ do: "delete", ...ref })
  phone.changeElsewhere({ delete: true })
  await phone.signIn()
  await phone.signOut()
  phone.edit(...undo)
  await phone.signIn()
  expect(phone.describe(phone.readAccount())).toEqual(["event new Dentist"])
})

describe("the account sends the item back, before or after the undo", () => {
  const task = { kind: "task", record: "task-1" } as const
  const typeInEvent: StudentEdit = {
    do: "change",
    ...ref,
    fields: { title: "Dentist, floor 2" },
  }
  const typeInTask: StudentEdit = {
    do: "change",
    ...task,
    fields: { text: "Exam in room 321" },
  }
  const [EXAM, CARD] = ["task 1 Exam: Dentist", "task 1 Card: Dentist"]
  const UNCHANGED = ["event 1 Dentist", CARD, EXAM]

  /**
   * What is typed while signed out, or all that happens once the phone is signed in.
   * Then what is deleted during the download, whether the undo comes after it, and what
   * the phone and the account both have, each task with the title of its event.
   */
  const RETURNS: [
    string,
    {
      typed?: StudentEdit[]
      elsewhere?: Fields
      prepare?: (phone: Phone) => Promise<void>
      deleted: typeof ref | typeof task
      isUndoneAfter: boolean
    },
    string[],
  ][] = [
    [
      "a task, before",
      { typed: [typeInTask], deleted: task, isUndoneAfter: false },
      ["event 1 Dentist", CARD, "task 1 Exam in room 321: Dentist"],
    ],
    [
      "a task, after",
      { typed: [typeInTask], deleted: task, isUndoneAfter: true },
      [...UNCHANGED, "task new Exam in room 321: Dentist"],
    ],
    [
      "the title of an event, before",
      { typed: [typeInEvent], deleted: ref, isUndoneAfter: false },
      [
        "event 1 Dentist, floor 2",
        "task 1 Card: Dentist, floor 2",
        "task 1 Exam: Dentist, floor 2",
      ],
    ],
    [
      "the title of an event, after",
      { typed: [typeInEvent], deleted: ref, isUndoneAfter: true },
      ["event 1 Dentist", "event new Dentist, floor 2", CARD, EXAM],
    ],
    [
      "an event and one of its tasks, after",
      { typed: [typeInEvent, typeInTask], deleted: ref, isUndoneAfter: true },
      [
        "event 1 Dentist",
        "event new Dentist, floor 2",
        CARD,
        EXAM,
        "task new Exam in room 321: Dentist, floor 2",
      ],
    ],
    [
      "a task deleted with its event, after",
      { typed: [typeInTask], deleted: ref, isUndoneAfter: true },
      [...UNCHANGED, "task new Exam in room 321: Dentist"],
    ],
    [
      "no edit that waits, before",
      { deleted: ref, isUndoneAfter: false },
      UNCHANGED,
    ],
    [
      "no edit that waits, after",
      { deleted: ref, isUndoneAfter: true },
      UNCHANGED,
    ],
    [
      "no edit that waits, and a newer title elsewhere",
      {
        elsewhere: { title: "Dentist, moved" },
        deleted: ref,
        isUndoneAfter: true,
      },
      [
        "event 1 Dentist, moved",
        "event new Dentist",
        "task 1 Card: Dentist, moved",
        "task 1 Exam: Dentist, moved",
      ],
    ],
    [
      "the same edit on another device",
      {
        typed: [typeInEvent],
        elsewhere: { title: "Dentist, floor 2" },
        deleted: ref,
        isUndoneAfter: true,
      },
      [
        "event 1 Dentist, floor 2",
        "task 1 Card: Dentist, floor 2",
        "task 1 Exam: Dentist, floor 2",
      ],
    ],
    [
      "an edit that a restore of the server lost",
      {
        prepare: async (phone) => {
          phone.backUp()
          phone.edit(typeInTask)
          await phone.client.syncNow()
          await phone.signOut()
          expect((await syncStorage.read([])).queue).toEqual([])
          phone.restore()
        },
        deleted: task,
        isUndoneAfter: true,
      },
      [...UNCHANGED, "task new Exam in room 321: Dentist"],
    ],
    [
      "an edit typed while the phone had no account",
      {
        prepare: async (phone) => {
          await phone.signOut()
          await phone.signIn("other-person", "doNotAdd")
          await phone.signOut()
          await phone.putBackCopy()
          phone.edit(typeInTask)
          expect((await syncStorage.read([])).queue).toEqual([])
        },
        deleted: task,
        isUndoneAfter: true,
      },
      [...UNCHANGED, "task new Exam in room 321: Dentist"],
    ],
  ]

  it.each(RETURNS)("%s", async (_, played, expected) => {
    const { typed = [], elsewhere, prepare, deleted, isUndoneAfter } = played
    const phone = await openPhone()
    const newTask = (record: string, text: string): StudentEdit => ({
      do: "create",
      kind: "task",
      record,
      fields: { owner: { personalEvent: "event-1" }, text },
    })
    phone.edit(
      {
        do: "create",
        ...ref,
        fields: { title: "Dentist", color: "#112233", time },
      },
      newTask("task-1", "Exam"),
      newTask("task-2", "Card"),
    )
    await phone.signIn()
    if (prepare) await prepare(phone)
    else {
      await phone.signOut()
      if (typed.length > 0) phone.edit(...typed)
      if (elsewhere) phone.changeElsewhere({ set: elsewhere })
    }

    let undo: StudentEdit[] = []
    await phone.signInWhile(() => {
      undo = phone.edit({ do: "delete", ...deleted }).undo
      if (!isUndoneAfter) phone.edit(...undo)
    })
    if (isUndoneAfter) phone.edit(...undo)
    await phone.client.syncNow()

    const describeAll = (records: Parameters<Phone["describe"]>[0]) => {
      const titles = new Map(
        records.map(({ record, fields }) => [record, fields?.title]),
      )
      return records
        .flatMap((one) => {
          const [line] = phone.describe([one])
          const owner = one.fields?.owner
          if (typeof owner !== "object" || owner === null) return `${line}`
          if (!("personalEvent" in owner)) return `${line}`
          const title = titles.get(String(owner.personalEvent))
          return `${line}: ${String(title)}`
        })
        .sort()
    }
    const { records, queue } = await syncStorage.read("all")
    expect(describeAll(records)).toEqual(expected.toSorted())
    expect(describeAll(phone.readAccount())).toEqual(expected.toSorted())
    expect(queue).toEqual([])
  })
})

// The app was updated, and could not give the owner its place at the start.
it("keeps a task under its event when only the copy says whose it is", async () => {
  const phone = await openPhone()
  const fields = { title: "Dentist", color: "#112233", time }
  const task = { kind: "task", record: "task-1" } as const
  phone.edit(
    { do: "create", ...ref, fields },
    { do: "create", ...ref, record: "event-2", fields },
    {
      do: "create",
      ...task,
      fields: { owner: { personalEvent: "event-2" }, text: "Card" },
    },
  )
  await phone.signIn()
  await withoutKnowing("task", "owner", async () => {
    const owner = { personalEvent: "event-1" }
    phone.changeElsewhere({ set: { owner } }, task)
    await phone.client.syncNow()
  })
  const back = phone.edit(...phone.edit({ do: "delete", ...ref }).undo)
  await phone.client.syncNow()
  const owner = { personalEvent: back.records[0]!.record }
  const onPhone = (await syncStorage.read("all")).records
  for (const records of [phone.readAccount(), onPhone])
    expect(records.filter(({ kind }) => kind === "task")).toEqual([
      expect.objectContaining({ fields: expect.objectContaining({ owner }) }),
    ])
})

it("leaves a task of the account under its event when the deleted one comes beside it", async () => {
  const phone = await openPhone()
  phone.edit(
    {
      do: "create",
      ...ref,
      fields: { title: "Dentist", color: "#112233", time },
    },
    {
      do: "create",
      kind: "task",
      record: "task-1",
      fields: { owner: { personalEvent: "event-1" }, text: "Card" },
    },
  )
  await phone.signIn()
  await phone.signOut()
  phone.changeElsewhere({ set: { title: "Newer" } })
  const { undo } = phone.edit({ do: "delete", ...ref })
  // The task comes back whole in the copy: the undo gives it its place.
  await withoutKnowing("task", "owner", () => phone.signIn())
  phone.edit(...undo)
  const { records } = await syncStorage.read("all")
  expect(phone.describe(records)).toEqual([
    "event 1 Newer",
    "event new Dentist",
    "task 1 Card",
  ])
  expect(records.find(({ kind }) => kind === "task")?.fields.owner).toEqual({
    personalEvent: "event-1",
  })
})
