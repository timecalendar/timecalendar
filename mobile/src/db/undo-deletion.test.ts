/** @jest-environment ./jest/node-environment.js */
import { type Fields, getNotInAccount } from "@timecalendar/client-core/sync"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"
import { openPhone, ref, time } from "@/test-support/phone-and-server"

import { type StudentEdit, syncStorage } from "./index"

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
    { onPhone: [], queued: [], inAccount: [] },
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
    { onPhone: [], queued: [], inAccount: [] },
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

describe("a task that moved to another event before the phone sent anything", () => {
  const task = { kind: "task", record: "task-1" } as const
  const moveTo = (event: string): StudentEdit => ({
    do: "change",
    ...task,
    fields: { owner: { personalEvent: event } },
  })
  const deleteEvent = (record: string): StudentEdit => ({
    do: "delete",
    kind: "personalEvent",
    record,
  })
  const describeTasks = (records: Parameters<Phone["describe"]>[0]) =>
    records
      .filter(({ kind }) => kind === "task")
      .map(({ fields }) => {
        const { personalEvent } = (fields?.owner ?? {}) as Fields
        const event = records.find(({ record }) => record === personalEvent)
        return `${String(fields?.text)}: ${String(event?.fields?.title)}`
      })

  async function begin() {
    const phone = await openPhone()
    const newEvent = (record: string, title: string): StudentEdit => ({
      do: "create",
      kind: "personalEvent",
      record,
      fields: { title, color: "#112233", time },
    })
    phone.edit(
      newEvent("event-1", "Basket"),
      newEvent("event-2", "Match"),
      newEvent("event-3", "Party"),
      {
        do: "create",
        ...task,
        fields: { owner: { personalEvent: "event-1" }, text: "Shoes" },
      },
    )
    await phone.signIn()
    return {
      phone,
      /** The tasks of the account in the end, which are those of the phone. */
      settle: async () => {
        await phone.client.syncNow()
        const { records, queue } = await syncStorage.read("all")
        expect(queue).toEqual([])
        const inAccount = describeTasks(phone.readAccount())
        expect(describeTasks(records)).toEqual(inAccount)
        return inAccount
      },
    }
  }

  it("goes with the event where it is now, also in the account", async () => {
    const { phone, settle } = await begin()
    phone.edit(moveTo("event-2"))
    phone.edit(deleteEvent("event-2"))
    expect(await settle()).toEqual([])
  })

  it("comes back once when the student takes this deletion back", async () => {
    const { phone, settle } = await begin()
    phone.edit(moveTo("event-2"))
    phone.edit(...phone.edit(deleteEvent("event-2")).undo)
    expect(await settle()).toEqual(["Shoes: Match"])
  })

  it("is offered back with the text that another device gave it", async () => {
    const { phone, settle } = await begin()
    phone.changeElsewhere({ set: { text: "Shoes, size 42" } }, task)
    phone.edit(moveTo("event-2"))
    phone.edit(deleteEvent("event-2"))
    expect(await settle()).toEqual([])
    expect((await syncStorage.read([])).offers).toEqual([
      expect.objectContaining({
        ...task,
        fields: expect.objectContaining({ text: "Shoes, size 42" }),
      }),
    ])
  })

  it("stays on the last event when the one that it left is deleted in between", async () => {
    const { phone, settle } = await begin()
    phone.edit(moveTo("event-2"))
    phone.edit(deleteEvent("event-1"))
    phone.edit(moveTo("event-3"))
    phone.edit(deleteEvent("event-2"))
    expect(await settle()).toEqual(["Shoes: Party"])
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

describe("what a deleted event has more than the one of the account", () => {
  const repeat = {
    from: "2027-01-11",
    shift: 0,
    every: 1,
    unit: "week",
    weekdays: null,
    until: "2027-06-30",
    zone: "Europe/Paris",
  }
  const partOf = { event: "event-0", day: "2027-01-11" }
  const EVENT = { title: "Dentist", color: "#112233" }

  /**
   * The phone has what another device added. The server is restored, and lost it: it
   * sends the event back without it, in the same words. Then what the account and the
   * phone have, and what the phone sent since the undo.
   */
  async function play(
    set: Fields,
    { here, isUndoneAfter = true }: { here?: Fields; isUndoneAfter?: boolean },
  ) {
    const phone = await openPhone()
    phone.edit({ do: "create", ...ref, fields: { ...EVENT, time } })
    await phone.signIn()
    phone.backUp()
    phone.changeElsewhere({ set })
    await phone.client.syncNow()
    await phone.signOut()
    phone.restore()
    if (here) phone.changeElsewhere({ set: here })
    let undo: StudentEdit[] = []
    await phone.signInWhile(() => {
      undo = phone.edit({ do: "delete", ...ref }).undo
      if (!isUndoneAfter) phone.edit(...undo)
    })
    const before = phone.sent.length
    const { records } = isUndoneAfter ? phone.edit(...undo) : { records: [] }
    await phone.client.syncNow()
    const { queue, records: onPhone } = await syncStorage.read("all")
    return {
      phone,
      records,
      queue,
      sent: phone.sent.slice(before),
      inAccount: phone.readAccount().map(({ record, fields }) => {
        return { record, fields }
      }),
      onPhone: onPhone.map(({ record, fields }) => ({ record, fields })),
    }
  }

  it.each<[string, Fields]>([
    ["how it repeats", { repeat }],
    ["the date that it changes", { partOf }],
    ["both", { repeat, partOf }],
  ])("goes to the event that is here again: %s", async (_, set) => {
    const played = await play(set, {})
    const back = [
      {
        record: "event-1",
        fields: expect.objectContaining({ ...EVENT, ...set }),
      },
    ]
    expect(played.inAccount).toEqual(back)
    expect(played.onPhone).toEqual(back)
    expect(played.records).toEqual([{ record: "event-1", outcome: "saved" }])
    // Nobody typed it now.
    expect(
      played.sent.map(({ record, at, set: its }) => [record, at, its]),
    ).toEqual(
      Object.entries(set).map(([name, value]) => [
        "event-1",
        null,
        { [name]: value },
      ]),
    )
    expect(played.queue).toEqual([])
  })

  // As for another title: the student would miss a rule, so it comes back beside.
  it.each<[string, Fields]>([
    ["another one", { repeat: { ...repeat, every: 2 } }],
    ["an emptied one", { repeat: null }],
  ])("leaves the rule of the account: %s", async (_, here) => {
    const { inAccount, onPhone } = await play({ repeat, partOf }, { here })
    const back = [
      { record: "event-1", fields: { ...EVENT, time, ...here } },
      {
        record: expect.not.stringMatching("event-1"),
        fields: { ...EVENT, time, repeat, partOf },
      },
    ]
    expect(inAccount).toEqual(back)
    expect(onPhone).toEqual(expect.arrayContaining(back))
    expect(onPhone).toHaveLength(2)
  })

  it("leaves the date of the account, and says nothing", async () => {
    const here = { partOf: { ...partOf, day: "2027-01-18" } }
    const { inAccount, onPhone, sent } = await play({ partOf }, { here })
    const back = [{ record: "event-1", fields: { ...EVENT, time, ...here } }]
    expect(inAccount).toEqual(back)
    expect(onPhone).toEqual(back)
    expect(sent).toEqual([])
  })

  it("comes back with the event when the undo is before the download", async () => {
    const played = await play({ repeat }, { isUndoneAfter: false })
    expect(played.inAccount).toMatchObject([
      { record: "event-1", fields: { repeat } },
    ])
    expect(played.onPhone).toEqual(played.inAccount)
  })

  it("is in the new event when the title is another one", async () => {
    const played = await play({ repeat }, { here: { title: "Moved" } })
    const fields = (title: string, more: Fields = {}) => ({
      record:
        title === "Moved" ? "event-1" : expect.not.stringMatching("event-1"),
      fields: { ...EVENT, title, time: expect.anything(), ...more },
    })
    expect(
      played.inAccount.toSorted((a, b) =>
        String(a.fields?.title) < String(b.fields?.title) ? -1 : 1,
      ),
    ).toEqual([fields("Dentist", { repeat }), fields("Moved")])
  })

  it("waits for a later version when this one cannot say what it is, and counts", async () => {
    const phone = await openPhone()
    phone.edit({ do: "create", ...ref, fields: { ...EVENT, time } })
    await phone.signIn()
    const { records, revision } = await syncStorage.read([ref])
    const invented = { ...records[0]!.fields, seats: { row: "B" } }
    await syncStorage.apply([{ do: "put", ...ref, fields: invented }], revision)
    await phone.signOut()
    let undo: StudentEdit[] = []
    await phone.signInWhile(() => {
      undo = phone.edit({ do: "delete", ...ref }).undo
    })
    phone.edit(...undo)
    await phone.client.syncNow()
    const { queue, records: after } = await syncStorage.read("all")
    expect(after).toMatchObject([{ record: "event-1", fields: invented }])
    expect(queue).toMatchObject([
      { action: "set", fields: ["seats"], at: null },
    ])
    expect(getNotInAccount(queue)).toMatchObject({ count: 1, waiting: [ref] })
    expect(phone.readAccount()).toHaveLength(1)
  })

  it("goes to no other account", async () => {
    const phone = await openPhone()
    phone.edit({ do: "create", ...ref, fields: { ...EVENT, time } })
    // Both accounts have the event, and one of them how it repeats.
    await phone.signInAsOther()
    await phone.signOut()
    await phone.signIn()
    phone.changeElsewhere({ set: { repeat } })
    await phone.client.syncNow()
    await phone.signOut()
    const { undo } = phone.edit({ do: "delete", ...ref })
    expect(undo).toMatchObject([{ fields: { repeat } }])
    await phone.signInAsOther()
    const before = phone.sent.length
    phone.edit(...undo)
    await phone.client.syncNow()
    const { queue, records } = await syncStorage.read("all")
    for (const all of [records, phone.readAccount()])
      expect(all).toEqual([
        expect.objectContaining({
          record: "event-1",
          fields: { ...EVENT, time },
        }),
      ])
    expect(phone.sent.slice(before)).toEqual([])
    expect(queue).toEqual([])
  })
})
