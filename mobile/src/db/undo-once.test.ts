/** @jest-environment ./jest/node-environment.js */
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { openPhone, ref, time } from "@/test-support/phone-and-server"

import { db, type StudentEdit, syncStorage, writeStudentEdits } from "./index"

// An undo belongs to the account of one person, and is played once. With the real
// engine and the model of the server.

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

type Phone = Awaited<ReturnType<typeof openPhone>>

const task = { kind: "task", record: "task-1" } as const
const subject = { kind: "subject", record: "algo" } as const
const mark = { kind: "classMark", record: "mark-1" } as const
const newEvent = (record: string, title: string): StudentEdit => ({
  do: "create",
  kind: "personalEvent",
  record,
  fields: { title, color: "#112233", time },
})
const SEED: StudentEdit[] = [
  newEvent("event-1", "Dentist"),
  newEvent("event-2", "Library"),
  {
    do: "create",
    ...task,
    fields: { owner: { personalEvent: "event-1" }, text: "Card" },
  },
  {
    do: "change",
    ...subject,
    fields: { rawTitle: "Algo", title: "Algorithms", note: "Room 3" },
  },
  {
    do: "change",
    ...mark,
    fields: { class: { uid: "class-1" }, hidden: false },
  },
]
const NEW = ["event new Dentist", "task new Card"]
const DELETION: StudentEdit = { do: "delete", ...ref }

async function openFilledPhone(): Promise<Phone> {
  const phone = await openPhone()
  phone.edit(...SEED)
  return phone
}

/** The deleted event and its task, 1 for the ids of before the deletion. */
const find = (phone: Phone, records: Parameters<Phone["describe"]>[0]) =>
  phone.describe(records).filter((line) => /Dentist|Card/u.test(line))

const REPEAT = {
  from: "2027-01-11",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2027-06-30",
  zone: "Europe/Paris",
}

const readPhone = async () => {
  const { records, queue } = await syncStorage.read("all")
  return { records, queue }
}

async function erase({ client }: Phone) {
  const { revision } = await syncStorage.read([])
  expect(await client.signOut("remove", revision)).toEqual({ step: "done" })
  expect(await readPhone()).toEqual({ records: [], queue: [] })
}

/** Plays it, sends it, and gives what it changed on the phone and in the account. */
async function playIn(phone: Phone, undo: StudentEdit[]) {
  const before = await readPhone()
  const account = phone.readAccount()
  const sent = phone.sent.length
  const { records } = phone.edit(...undo)
  const after = await readPhone()
  await phone.client.syncNow()
  expect(phone.readAccount()).toEqual(account)
  expect(after).toEqual(before)
  expect(phone.sent.slice(sent)).toEqual([])
  return records.map(({ outcome }) => outcome)
}

/** Everything that a screen offers to take back. */
const GESTURES: [string, StudentEdit[]][] = [
  ["a deleted event and its task", [DELETION]],
  ["a deleted task", [{ do: "delete", ...task }]],
  ["a changed event", [{ do: "change", ...ref, fields: { title: "Doctor" } }]],
  [
    "a task given to another event",
    [
      {
        do: "change",
        ...task,
        fields: { owner: { personalEvent: "event-2" } },
      },
    ],
  ],
  ["a new event", [newEvent("event-3", "Bank")]],
  ["a changed subject", [{ do: "change", ...subject, fields: { note: "4" } }]],
  [
    "an exam that is dismissed, for its class and its subject",
    [
      { do: "change", ...mark, fields: { exam: "dismissed" } },
      { do: "change", ...subject, fields: { exam: "dismissed" } },
    ],
  ],
  ["a hidden class", [{ do: "change", ...mark, fields: { hidden: true } }]],
]

describe("in the account of another person", () => {
  describe.each(GESTURES)("the undo of %s", (_, gesture) => {
    // With "add" the account of the other person has the same items.
    it.each(["add", "doNotAdd"] as const)(
      "writes nothing, signed in with %s",
      async (choice) => {
        const phone = await openFilledPhone()
        await phone.signIn()
        const { undo } = phone.edit(...gesture)
        expect(undo.length).toBeGreaterThan(0)
        await phone.signOut()
        await phone.signIn("other-person", choice)
        expect(new Set(await playIn(phone, undo))).toEqual(
          new Set(["unchanged"]),
        )
      },
    )
  })

  it("leaves the values that this person gave a subject and a class", async () => {
    const phone = await openFilledPhone()
    await phone.signInAsOther()
    await phone.signOut()
    await phone.signIn()
    const { undo } = phone.edit(
      { do: "change", ...subject, fields: { note: "Mine" } },
      { do: "change", ...mark, fields: { hidden: true } },
    )
    await phone.signOut()
    await phone.signIn("other-person", "doNotAdd")
    phone.edit(
      { do: "change", ...subject, fields: { note: "Theirs" } },
      { do: "change", ...mark, fields: { hidden: true, exam: "forced" } },
    )
    await phone.client.syncNow()
    await playIn(phone, undo)
    const records = phone.readAccount()
    expect(records.find(({ kind }) => kind === "subject")).toMatchObject({
      fields: { note: "Theirs" },
    })
    expect(records.find(({ kind }) => kind === "classMark")).toMatchObject({
      fields: { hidden: true, exam: "yes" },
    })
  })

  it("writes nothing when it was deleted after signing out with [Keep]", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    await phone.signOut()
    const { undo } = phone.edit(DELETION)
    await phone.signInAsOther()
    await playIn(phone, undo)
  })

  it("still comes back once the first person is here again", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const { undo } = phone.edit(DELETION)
    await phone.client.syncNow()
    await phone.signOut()
    await phone.signInAsOther()
    await playIn(phone, undo)
    await erase(phone)
    await phone.signIn()
    phone.edit(...undo)
    await phone.client.syncNow()
    expect(find(phone, phone.readAccount())).toEqual(NEW)
  })
})

describe("the choices", () => {
  const comesBack = async (phone: Phone, undo: StudentEdit[]) => {
    phone.edit(...undo)
    return find(phone, (await readPhone()).records)
  }

  it("follows the same person into an account that started again", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    phone.changeElsewhere({ set: { repeat: REPEAT } })
    await phone.client.syncNow()
    const { undo } = phone.edit(DELETION)
    expect(undo).toMatchObject([{ unknown: { repeat: REPEAT } }, {}])
    const { memory, revision } = await syncStorage.read([])
    await syncStorage.apply(
      [{ do: "remember", memory: { ...memory!, account: "started-again" } }],
      revision,
    )
    expect(await comesBack(phone, undo)).toEqual(NEW)
    const { records } = await readPhone()
    for (const { fields } of records)
      expect(fields).not.toHaveProperty("repeat")
  })

  it("comes back once the copy is put back, and the next sheet counts it", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    await phone.signOut()
    await phone.signIn("other-person", "doNotAdd")
    phone.edit(newEvent("event-4", "Dentist"))
    const { undo } = phone.edit({ do: "delete", ...ref, record: "event-4" })
    await phone.signOut()
    await phone.putBackCopy()
    const count = async () => {
      const { personalEvents, tasks } = (await phone.readSheet("third-person"))
        .onDevice
      return { personalEvents, tasks }
    }
    expect(await count()).toEqual({ personalEvents: 2, tasks: 1 })
    phone.edit(...undo)
    expect(await count()).toEqual({ personalEvents: 3, tasks: 1 })
  })

  it.each([
    ["without an account", false],
    ["when the account had just been deleted", true],
  ])("goes to whoever joins after a deletion made %s", async (_, isDeleted) => {
    const phone = await openFilledPhone()
    if (isDeleted) {
      await phone.signIn()
      const { memory, revision } = await syncStorage.read([])
      await syncStorage.apply(
        [{ do: "remember", memory: { ...memory!, status: "deleted" } }],
        revision,
      )
    }
    const { undo } = phone.edit(DELETION)
    if (isDeleted) {
      await phone.client.closeAccountDeleted()
      expect((await syncStorage.read([])).memory).toBeNull()
    }
    await phone.signInAsOther()
    expect(await comesBack(phone, undo)).toEqual(NEW)
  })
})

describe("played a second time", () => {
  it.each([
    ["with an account", ["signIn"]],
    ["without an account", []],
    ["after signing out with [Keep]", ["signIn", "signOut"]],
  ] as const)("writes nothing, %s", async (_, steps) => {
    const phone = await openFilledPhone()
    for (const step of steps) await phone[step]()
    const { undo } = phone.edit(DELETION)
    const first = phone.edit(...undo)
    const before = dump(database)
    const second = phone.edit(...undo)
    expect(dump(database)).toEqual(before)
    // It gives the ids that the items have now.
    expect(second).toEqual({
      records: first.records.map(({ record }) => ({
        record,
        outcome: "unchanged",
      })),
      undo: [],
    })
    expect(find(phone, (await readPhone()).records)).toHaveLength(2)
  })

  it.each(GESTURES)(
    "leaves what was typed since the undo of %s",
    async (_, gesture) => {
      const phone = await openFilledPhone()
      await phone.signIn()
      const { undo } = phone.edit(...gesture)
      phone.edit(...undo)
      phone.edit(...gesture)
      const before = dump(database)
      phone.edit(...undo)
      expect(dump(database)).toEqual(before)
    },
  )

  it("leaves away what was deleted again", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const { undo } = phone.edit(DELETION)
    const { record } = phone.edit(...undo).records[0]!
    phone.edit({ do: "delete", ...ref, record })
    await phone.client.syncNow()
    await playIn(phone, undo)
    expect(find(phone, (await readPhone()).records)).toEqual([])
  })

  it("writes nothing when both are in one call", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const { undo } = phone.edit(DELETION)
    const { records } = phone.edit(...undo, ...undo)
    expect(find(phone, (await readPhone()).records)).toEqual(NEW)
    expect(records.slice(2)).toEqual(
      records
        .slice(0, 2)
        .map(({ record }) => ({ record, outcome: "unchanged" })),
    )
  })

  it("still gives the event that came back to a task of the same call", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const ofTask = phone.edit({ do: "delete", ...task }).undo
    const ofEvent = phone.edit(DELETION).undo
    const { record } = phone.edit(...ofEvent).records[0]!
    phone.edit(...ofEvent, ...ofTask)
    await phone.client.syncNow()
    for (const records of [phone.readAccount(), (await readPhone()).records]) {
      expect(find(phone, records)).toEqual(NEW)
      expect(records.find(({ kind }) => kind === "task")?.fields).toMatchObject(
        { owner: { personalEvent: record }, text: "Card" },
      )
    }
  })

  it.each([
    {
      order: "the first undo, then the second",
      isSwapped: false,
      isPlayed: false,
    },
    {
      order: "the second undo, then the first",
      isSwapped: true,
      isPlayed: false,
    },
    { order: "both already played", isSwapped: false, isPlayed: true },
  ])(
    "gives a task the event that came back twice: $order",
    async ({ isSwapped, isPlayed }) => {
      const phone = await openFilledPhone()
      await phone.signIn()
      const ofTask = phone.edit({ do: "delete", ...task }).undo
      const first = phone.edit(DELETION).undo
      const { record } = phone.edit(...first).records[0]!
      const second = phone.edit({ do: "delete", ...ref, record }).undo
      if (isPlayed) phone.edit(...second)
      const ofEvent = isSwapped ? [...second, ...first] : [...first, ...second]
      phone.edit(...ofEvent, ...ofTask)
      await phone.client.syncNow()
      for (const records of [
        phone.readAccount(),
        (await readPhone()).records,
      ]) {
        expect(find(phone, records)).toEqual(NEW)
        const event = records.find((one) => find(phone, [one])[0] === NEW[0])!
        expect(event.record).not.toBe(record)
        expect(
          records.find(({ kind }) => kind === "task")?.fields,
        ).toMatchObject({
          owner: { personalEvent: event.record },
          text: "Card",
        })
      }
    },
  )

  it("writes when the first one did not find the item", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const { undo } = phone.edit({
      do: "change",
      ...ref,
      fields: { title: "Doctor" },
    })
    await phone.client.syncNow()
    await erase(phone)
    expect(phone.edit(...undo).records).toMatchObject([{ outcome: "missing" }])
    await phone.signIn()
    expect(phone.edit(...undo).records).toMatchObject([{ outcome: "saved" }])
    await phone.client.syncNow()
    expect(find(phone, phone.readAccount())).toEqual([
      "event 1 Dentist",
      "task 1 Card",
    ])
  })

  it("writes nothing when the first one had nothing left to change", async () => {
    const phone = await openFilledPhone()
    await phone.signIn()
    const edit = {
      do: "change",
      ...ref,
      fields: { title: "Doctor" },
    } as const
    const { undo } = phone.edit(edit)
    await phone.client.syncNow()
    phone.changeElsewhere({ set: { title: "Dentist" } })
    await phone.client.syncNow()
    expect(phone.edit(...undo).records).toMatchObject([
      { outcome: "unchanged" },
    ])
    phone.edit(edit)
    await phone.client.syncNow()
    await playIn(phone, undo)
  })

  it("puts back only once the fields that the phone does not show", async () => {
    const phone = await openPhone()
    phone.edit(newEvent("event-1", "Dentist"))
    await phone.signIn()
    phone.backUp()
    phone.changeElsewhere({ set: { repeat: REPEAT } })
    await phone.client.syncNow()
    await phone.signOut()
    phone.restore()
    let undo: StudentEdit[] = []
    await phone.signInWhile(() => {
      undo = phone.edit(DELETION).undo
    })
    phone.edit(...undo)
    await phone.client.syncNow()
    expect(phone.readAccount()).toMatchObject([{ fields: { repeat: REPEAT } }])
    // Another device takes it away: it stays away.
    phone.changeElsewhere({ set: { repeat: null } })
    await phone.client.syncNow()
    await playIn(phone, undo)
  })
})

it("can be played again when its first play was not saved", async () => {
  const phone = await openFilledPhone()
  await phone.signIn()
  const { undo } = phone.edit(DELETION)
  const deleted = dump(database)
  let count = 0
  const playFailingAt = (failing: number): boolean => {
    count = 0
    database.onExecute = () => {
      if (++count === failing) throw new Error("disk full")
    }
    try {
      phone.edit(...undo)
      return false
    } catch {
      return true
    } finally {
      database.onExecute = undefined
    }
  }
  // Each statement in turn, the last one being the end of the transaction.
  let failing = 1
  while (playFailingAt(failing)) {
    expect(dump(database)).toEqual(deleted)
    failing += 1
  }
  expect(failing).toBeGreaterThan(5)
  // The one that did not fail was the first to be saved, and the only one.
  expect(phone.edit(...undo).undo).toEqual([])
  expect(find(phone, (await readPhone()).records)).toEqual(NEW)
})

it("can be played again when the transaction of its caller failed later", async () => {
  const phone = await openFilledPhone()
  await phone.signIn()
  const { undo } = phone.edit(DELETION)
  const deleted = dump(database)
  expect(() =>
    db.transaction((tx) => {
      expect(writeStudentEdits(undo, { tx }).records).toMatchObject([
        { outcome: "saved" },
        { outcome: "saved" },
      ])
      throw new Error("the caller fails")
    }),
  ).toThrow("the caller fails")
  expect(dump(database)).toEqual(deleted)
  phone.edit(...undo)
  expect(find(phone, (await readPhone()).records)).toEqual(NEW)
})
