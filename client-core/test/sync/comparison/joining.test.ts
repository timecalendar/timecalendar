import { describe, expect, it } from "vitest"
import type { LocalRecord, SyncOperation } from "../../../src/sync/contract"
import { comparePositions } from "../../../src/sync/comparison/positions"
import {
  ACCOUNT,
  ALGEBRA,
  CALENDAR,
  CLASS_TASK,
  DENTIST,
  ENGLISH,
  EVENT,
  EVENT_TASK,
  id,
  INFO,
  NOW,
  OTHER_CALENDAR,
  REPORT,
  stored,
  storedCalendar,
  subjectId,
  VITALE,
} from "../examples/data"
import type { StoredRecord } from "../examples"
import {
  account,
  type Compared,
  compareWith,
  find,
  item,
  memory,
  OTHER_PERSON,
  row,
  rowsOf,
} from "./helpers"

const OTHER_EVENT = id("e", 2)
const event = (record: string) => ({ kind: "personalEvent", record })
const task = (record: string) => ({ kind: "task", record })
const CALENDAR_FIELDS = { name: "L3 Info", visible: true }
const NOTHING = {
  calendars: [],
  personalEvents: 0,
  tasks: 0,
  subjects: 0,
  classMarks: 0,
}

const ALGEBRA_ID = subjectId(ALGEBRA)
const subject = (fields: LocalRecord["fields"]) => ({
  rawTitle: ALGEBRA,
  ...fields,
})

/** What a student typed for months. */
const FULL_PHONE = [
  item("calendar", CALENDAR, CALENDAR_FIELDS, { calendar: INFO }),
  item("personalEvent", EVENT, DENTIST),
  item("task", EVENT_TASK, VITALE),
  item("task", CLASS_TASK, REPORT),
  item("subject", ALGEBRA_ID, subject({ color: "#112233" })),
  item("classMark", "aaaa", { class: { uid: "a" }, hidden: true }),
]

const does = (operations: readonly SyncOperation[]) => [
  ...new Set(operations.map((operation) => operation.do)),
]

const positionOf = ({ fields }: LocalRecord) => {
  const position = fields["position"]
  if (typeof position !== "string") throw new Error("A task has a position")
  return position
}

/** The order of the list on the screen. */
const tasksInOrder = ({ after }: Compared) =>
  after.records
    .filter(({ kind }) => kind === "task")
    .toSorted((a, b) => comparePositions(positionOf(a), positionOf(b)))
    .map(({ fields }) => fields["text"])

describe("the question", () => {
  it("is asked before an account exists, and everything goes up", async () => {
    const { result, before, after, sent } = await compareWith(
      { records: FULL_PHONE },
      null,
    )
    const contents = {
      calendars: ["L3 Info"],
      personalEvents: 1,
      tasks: 2,
      subjects: 1,
      classMarks: 1,
    }
    expect(result.sheet).toEqual({
      account: "notStarted",
      isFromOtherAccount: false,
      onDevice: contents,
      inAccount: NOTHING,
      added: contents,
      replaces: null,
      notKept: [],
    })
    expect(after.records).toEqual(before.records)
    expect(after.setAside).toBeNull()
    // Calendars and subjects first, events before their tasks.
    expect(rowsOf(after).map(({ kind }) => kind)).toEqual([
      "calendar",
      "subject",
      "classMark",
      "personalEvent",
      "task",
      "task",
    ])
    expect(
      after.queue.every(
        ({ action, at, seen }) =>
          action === "create" && at === null && seen === 0,
      ),
    ).toBe(true)
    expect(sent.results.every(({ status }) => status === "ok")).toBe(true)
    expect(sent.count).toBe(FULL_PHONE.length)
  })

  it("is asked before an account exists although the device is empty", async () => {
    const { result } = await compareWith({}, null)
    expect(result.sheet).toEqual({
      account: "notStarted",
      isFromOtherAccount: false,
      onDevice: NOTHING,
      inAccount: NOTHING,
      added: NOTHING,
      replaces: null,
      notKept: [],
    })
    expect(result.add).toEqual([])
  })

  it("says that a started account is empty", async () => {
    const { result } = await compareWith(
      { records: FULL_PHONE },
      account(9, []),
    )
    expect(result.sheet?.account).toBe("empty")
    expect(does(result.add)).toEqual(["queue"])
  })

  it("is not asked on an empty phone, which receives everything", async () => {
    const { result, after, sent } = await compareWith(
      {},
      account(50, [
        stored("personalEvent", EVENT, 40, DENTIST),
        stored("task", EVENT_TASK, 41, VITALE),
      ]),
    )
    expect(result.sheet).toBeNull()
    expect(does(result.add)).toEqual(["put"])
    expect(after.queue).toEqual([])
    expect(after.records).toHaveLength(2)
    expect(sent.count).toBe(2)
  })

  it("is not asked for another value, which the last screen says", async () => {
    const { result, after } = await compareWith(
      {
        records: [
          item("subject", ALGEBRA_ID, subject({ title: "Algèbre", note: "A" })),
        ],
      },
      account(50, [
        stored(
          "subject",
          ALGEBRA_ID,
          40,
          subject({ title: "Maths", note: "B" }),
        ),
      ]),
    )
    expect(result.sheet).toBeNull()
    expect(result.differences).toEqual([
      {
        kind: "subject",
        record: ALGEBRA_ID,
        name: ALGEBRA,
        field: "title",
        onDevice: "Algèbre",
        inAccount: "Maths",
      },
      {
        kind: "subject",
        record: ALGEBRA_ID,
        name: "Maths",
        field: "note",
        onDevice: "A",
        inAccount: "B",
      },
    ])
    // The copy keeps what was replaced for 30 days.
    expect(after.setAside).toEqual({ savedAt: NOW })
    expect(after.queue).toEqual([])
  })

  it("is not asked for an emptied subject or an automatic mark", async () => {
    const { result, after } = await compareWith(
      {
        records: [
          item("subject", ALGEBRA_ID, subject({ title: null, color: null })),
          item("classMark", "aaaa", { class: { uid: "a" }, hidden: false }),
        ],
      },
      account(50, []),
    )
    expect(result.sheet).toBeNull()
    expect(after.queue).toHaveLength(2)
  })

  it("names only what the account lacks", async () => {
    // A sibling's tablet: the same timetable does not prove the same person.
    const { result } = await compareWith(
      { records: FULL_PHONE },
      account(50, [
        storedCalendar(OTHER_CALENDAR, 40, CALENDAR_FIELDS, INFO.id),
        storedCalendar(
          id("5", 3),
          40,
          { name: "Anglais", visible: true },
          ENGLISH.id,
        ),
        stored("subject", ALGEBRA_ID, 41, subject({ note: "Salle 4" })),
      ]),
    )
    expect(result.sheet).toEqual({
      account: "full",
      isFromOtherAccount: false,
      onDevice: {
        calendars: ["L3 Info"],
        personalEvents: 1,
        tasks: 2,
        subjects: 1,
        classMarks: 1,
      },
      inAccount: { ...NOTHING, calendars: ["L3 Info", "Anglais"], subjects: 1 },
      // The subject has a colour that the account never set.
      added: {
        ...NOTHING,
        personalEvents: 1,
        tasks: 2,
        subjects: 1,
        classMarks: 1,
      },
      replaces: null,
      notKept: [],
    })
  })

  it.each([
    {
      name: "another person",
      rest: { account: "other", person: OTHER_PERSON },
      isOther: true,
    },
    {
      name: "another person, whose account a restore erased",
      rest: {
        account: "other",
        person: OTHER_PERSON,
        stopped: { reason: "notStarted", since: NOW },
      },
      isOther: true,
    },
    {
      name: "the same student, whose account a restore erased",
      rest: {
        account: "erased",
        stopped: { reason: "notStarted", since: NOW },
      },
      isOther: false,
    },
    {
      name: "the same student, who signed out of the erased account",
      rest: { account: "erased", status: "kept" },
      isOther: false,
    },
    { name: "a deleted account", rest: { status: "deleted" }, isOther: false },
    {
      name: "another person, after keeping",
      rest: { account: "other", person: OTHER_PERSON, status: "kept" },
      isOther: true,
    },
  ] as const)("knows data of $name", async ({ rest, isOther }) => {
    const { result, after } = await compareWith(
      {
        records: [item("task", CLASS_TASK, REPORT)],
        queue: [row(task(CLASS_TASK), "old", ["text"])],
        memory: memory(rest),
      },
      account(50, [stored("personalEvent", EVENT, 40, DENTIST)]),
    )
    expect(result.sheet?.isFromOtherAccount).toBe(isOther)
    // Its rows never reach this account: the item goes up as a repair.
    expect(rowsOf(after)).toEqual([
      {
        ...task(CLASS_TASK),
        action: "create",
        fields: ["owner", "text", "done", "position"],
        at: null,
        seen: 50,
      },
    ])
  })

  it("resumes without a question after signing out with 'keep'", async () => {
    const queue = [row(task(CLASS_TASK), "offline", ["text"])]
    const { result, after } = await compareWith(
      {
        records: [
          item("task", CLASS_TASK, { ...REPORT, text: "Rendre le TP" }),
        ],
        queue,
        memory: memory({ status: "kept" }),
      },
      account(50, [stored("task", CLASS_TASK, 40, REPORT)]),
    )
    expect(result.sheet).toBeNull()
    expect(after.queue).toEqual(queue)
  })

  it("asks again when a restore erased the account, for the same student", async () => {
    const { result } = await compareWith(
      {
        records: FULL_PHONE,
        memory: memory({ stopped: { reason: "notStarted", since: NOW } }),
      },
      null,
    )
    expect(result.sheet).toMatchObject({
      account: "notStarted",
      isFromOtherAccount: false,
    })
  })
})

describe("[Add]", () => {
  it("adds two sets of data and says the values that differ", async () => {
    const { result, after, sent } = await compareWith(
      {
        records: [
          item(
            "subject",
            ALGEBRA_ID,
            subject({ note: "Salle 4", emoji: "📐" }),
          ),
          item("task", CLASS_TASK, REPORT),
        ],
      },
      account(50, [
        stored("subject", ALGEBRA_ID, 40, subject({ note: "M. Le Goff" })),
        stored("personalEvent", EVENT, 41, DENTIST),
      ]),
    )
    expect(result.differences).toMatchObject([
      { field: "note", onDevice: "Salle 4", inAccount: "M. Le Goff" },
    ])
    expect(
      find(after.records, { kind: "subject", record: ALGEBRA_ID }),
    ).toEqual(
      item("subject", ALGEBRA_ID, subject({ note: "M. Le Goff", emoji: "📐" })),
    )
    expect(rowsOf(after)).toMatchObject([
      { kind: "subject", action: "set", fields: ["emoji"], at: null, seen: 50 },
      { kind: "task", action: "create", at: null, seen: 50 },
    ])
    expect(sent.count).toBe(3)
  })

  it("keeps a field cleared in the account, and says it", async () => {
    const { result, after, sent } = await compareWith(
      { records: [item("subject", ALGEBRA_ID, subject({ note: "Salle 4" }))] },
      account(50, [stored("subject", ALGEBRA_ID, 40, subject({ note: null }))]),
    )
    expect(result.differences).toMatchObject([
      { field: "note", onDevice: "Salle 4", inAccount: null },
    ])
    expect(after.queue).toEqual([])
    expect(after.records[0]?.fields["note"]).toBeNull()
    expect(sent.count).toBe(1)
  })

  it("does not count two writings of one value as a difference", async () => {
    const { result } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, {
            title: "Re\u0301vision",
            color: "#2f6fed",
            time: {
              endsAt: "2026-10-20T13:30:00.000Z",
              startsAt: "2026-10-20T13:00:00.000Z",
            },
          }),
        ],
      },
      account(50, [
        stored("personalEvent", EVENT, 40, {
          ...DENTIST,
          title: "R\u00e9vision",
        }),
      ]),
    )
    expect(result.differences).toEqual([])
  })

  it("places its tasks after those of the account, in their order", async () => {
    const own = (number: number, text: string, position: string) =>
      item("task", id("a", number), { ...REPORT, text, position })
    const compared = await compareWith(
      { records: [own(3, "c", "k"), own(1, "a", "B"), own(2, "b", "V")] },
      account(50, [
        stored("task", id("a", 8), 40, { ...REPORT, text: "x", position: "V" }),
        stored("task", id("a", 9), 41, { ...REPORT, text: "y", position: "l" }),
      ]),
    )
    expect(tasksInOrder(compared)).toEqual(["x", "y", "a", "b", "c"])
  })

  it("leaves the places of tasks that are after already", async () => {
    const { after } = await compareWith(
      { records: [item("task", CLASS_TASK, REPORT)] },
      account(50, [
        stored("task", EVENT_TASK, 40, { ...REPORT, position: "0" }),
      ]),
    )
    expect(find(after.records, task(CLASS_TASK))).toEqual(
      item("task", CLASS_TASK, REPORT),
    )
  })

  it.each(["z", "zz", "Vz", "zV", "z".repeat(120)])(
    "finds places after the position %s",
    async (position) => {
      const texts = Array.from({ length: 70 }, (_, index) => `t${100 + index}`)
      const compared = await compareWith(
        {
          records: texts.map((text, index) =>
            item("task", id("a", index), { ...REPORT, text, position: "V" }),
          ),
        },
        account(50, [
          stored("task", id("a", 99), 40, {
            ...REPORT,
            text: "last",
            position,
          }),
        ]),
      )
      expect(tasksInOrder(compared)).toEqual(["last", ...texts])
      const places = compared.after.records.map(positionOf)
      expect(places.every((one) => /^[\dA-Za-z]{1,128}$/u.test(one))).toBe(true)
      expect(new Set(places).size).toBe(71)
    },
  )
})

describe("an event typed on both sides", () => {
  const TIME = { startsAt: DENTIST.time.startsAt, endsAt: DENTIST.time.endsAt }
  const PLAIN = { title: "Dentiste", color: "#2F6FED", time: TIME }

  it.each([
    { name: "everything equal", device: DENTIST, server: DENTIST, isOne: true },
    {
      name: "no place and an emptied place",
      device: PLAIN,
      server: { ...PLAIN, location: null },
      isOne: true,
    },
    {
      name: "another colour",
      device: { ...DENTIST, color: "#C0392B" },
      server: DENTIST,
      isOne: true,
    },
    {
      name: "one description only, here",
      device: { ...DENTIST, description: "Apporter la radio" },
      server: DENTIST,
      isOne: true,
    },
    {
      name: "one description only, in the account",
      device: { ...DENTIST, description: "" },
      server: { ...DENTIST, description: "Apporter la radio" },
      isOne: true,
    },
    {
      name: "two descriptions",
      device: { ...DENTIST, description: "Apporter la radio" },
      server: { ...DENTIST, description: "Étage 2" },
      isOne: false,
    },
    {
      name: "another title",
      device: { ...DENTIST, title: "dentiste" },
      server: DENTIST,
      isOne: false,
    },
    {
      name: "another start",
      device: {
        ...DENTIST,
        time: { ...TIME, startsAt: "2026-10-20T12:00:00Z" },
      },
      server: DENTIST,
      isOne: false,
    },
    {
      name: "another end",
      device: { ...DENTIST, time: { ...TIME, endsAt: "2026-10-20T14:00:00Z" } },
      server: DENTIST,
      isOne: false,
    },
    {
      name: "another place",
      device: { ...DENTIST, location: "Rennes" },
      server: DENTIST,
      isOne: false,
    },
  ])("$name: one event is $isOne", async ({ name, device, server, isOne }) => {
    const { result, after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", OTHER_EVENT, device),
          item("task", CLASS_TASK, {
            ...VITALE,
            owner: { personalEvent: OTHER_EVENT },
          }),
        ],
      },
      account(50, [stored("personalEvent", EVENT, 40, server)]),
    )
    // Met, it still counts when the account lacked its description.
    const isDescriptionAdded = name === "one description only, here"
    expect(result.sheet?.added.personalEvents).toBe(
      isOne && !isDescriptionAdded ? 0 : 1,
    )
    expect(sent.count).toBe(isOne ? 2 : 3)
    // The task follows its event.
    expect(find(after.records, task(CLASS_TASK))?.fields?.["owner"]).toEqual({
      personalEvent: isOne ? EVENT : OTHER_EVENT,
    })
    const text = "description" in device && device.description
    if (isOne && text)
      expect(find(sent.records, event(EVENT))?.fields?.["description"]).toBe(
        text,
      )
  })

  it.each([
    { name: "fills one never set", server: {}, kept: "yes", isSaid: false },
    {
      name: "leaves one that was cleared",
      server: { exam: null },
      kept: null,
      isSaid: true,
    },
    {
      name: "keeps the one of the account",
      server: { exam: "no" },
      kept: "no",
      isSaid: true,
    },
  ])("with an exam mark $name", async ({ server, kept, isSaid }) => {
    const { result, after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", OTHER_EVENT, { ...DENTIST, exam: "yes" }),
        ],
      },
      account(50, [
        stored("personalEvent", EVENT, 40, { ...DENTIST, ...server }),
      ]),
    )
    const expected = { ...DENTIST, exam: kept }
    expect(find(after.records, event(EVENT))?.fields).toEqual(expected)
    expect(find(sent.records, event(EVENT))?.fields).toEqual(expected)
    expect(result.differences.map(({ field }) => field)).toEqual(
      isSaid ? ["exam"] : [],
    )
  })

  it("meets one other at most: two equal ones here stay two", async () => {
    const { sent, after } = await compareWith(
      {
        records: [
          item("personalEvent", OTHER_EVENT, DENTIST),
          item("personalEvent", id("e", 3), DENTIST),
        ],
      },
      account(50, [stored("personalEvent", EVENT, 40, DENTIST)]),
    )
    expect(after.records).toHaveLength(2)
    expect(sent.count).toBe(2)
  })

  it("meets the one with the same description first", async () => {
    const described = { ...DENTIST, description: "Apporter la radio" }
    const { after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", id("e", 3), DENTIST),
          item("personalEvent", id("e", 4), described),
        ],
      },
      account(50, [
        stored("personalEvent", EVENT, 40, described),
        stored("personalEvent", OTHER_EVENT, 41, DENTIST),
      ]),
    )
    expect(after.queue).toEqual([])
    expect(sent.count).toBe(2)
  })

  it("keeps its id when the account has it, whatever another one says", async () => {
    const { result, after } = await compareWith(
      { records: [item("personalEvent", EVENT, DENTIST)] },
      account(50, [
        stored("personalEvent", EVENT, 40, { ...DENTIST, title: "Kiné" }),
        stored("personalEvent", OTHER_EVENT, 41, DENTIST),
      ]),
    )
    expect(result.differences).toMatchObject([
      { record: EVENT, onDevice: "Dentiste", inAccount: "Kiné" },
    ])
    expect(after.records).toHaveLength(2)
  })

  it("never combines tasks", async () => {
    const { sent } = await compareWith(
      { records: [item("task", CLASS_TASK, REPORT)] },
      account(50, [stored("task", id("a", 9), 40, REPORT)]),
    )
    expect(sent.count).toBe(2)
  })
})

describe("[Do not add]", () => {
  const records: StoredRecord[] = [stored("personalEvent", EVENT, 40, DENTIST)]

  it("sets the device's data aside and puts the account's in its place", async () => {
    const { result, after, sent } = await compareWith(
      {
        records: FULL_PHONE.slice(2),
        queue: [row(task(CLASS_TASK), "old", ["text"])],
        memory: memory({ account: "other" }),
      },
      account(50, records),
      { choice: "doNotAdd" },
    )
    expect(does(result.doNotAdd)).toEqual(["setAside", "erase", "put"])
    expect(after.setAside).toEqual({ savedAt: NOW })
    expect(after.records).toEqual([item("personalEvent", EVENT, DENTIST)])
    expect(after.queue).toEqual([])
    expect(sent.count).toBe(1)
  })

  it("is known without a sheet too, for a refusal given on an earlier one", async () => {
    const emptied = item("subject", "emptied", { rawTitle: "Chimie" })
    const { result, after } = await compareWith(
      { records: [emptied] },
      account(50, records),
      {
        choice: "doNotAdd",
      },
    )
    expect(result.sheet).toBeNull()
    expect(after.records).toEqual([item("personalEvent", EVENT, DENTIST)])
    expect(after.setAside).toEqual({ savedAt: NOW })
    expect(after.queue).toEqual([])
  })

  it("leaves an empty phone before a new account", async () => {
    const { after } = await compareWith({ records: FULL_PHONE }, null, {
      choice: "doNotAdd",
    })
    expect(after.records).toEqual([])
    expect(after.setAside).toEqual({ savedAt: NOW })
  })
})

it("knows the account by its id, and never two accounts as one", async () => {
  const { result } = await compareWith(
    {
      records: [item("task", CLASS_TASK, REPORT)],
      memory: memory({ person: OTHER_PERSON }),
    },
    account(50, [], {
      account: { ...account(0, []).account, id: `${ACCOUNT}2`, version: 50 },
    }),
  )
  expect(result.sheet?.isFromOtherAccount).toBe(true)
})

describe("a copy that is already set aside", () => {
  const SINCE = "2026-03-12T07:30:00Z"
  const COPIED = [item("task", CLASS_TASK, { ...REPORT, text: "In the copy" })]
  const setAside = { savedAt: SINCE, records: COPIED }
  const full = account(50, [stored("personalEvent", EVENT, 40, DENTIST)])

  it("stays with [Add] into a full account", async () => {
    const device = { records: FULL_PHONE, setAside }
    const { result, after, copy } = await compareWith(device, full)
    expect(result.sheet?.account).toBe("full")
    expect(does(result.add)).not.toContain("setAside")
    expect(after.setAside).toEqual({ savedAt: SINCE })
    expect(copy).toEqual(COPIED)
  })

  it("stays when the device joins without a question", async () => {
    const records = [item("personalEvent", EVENT, DENTIST)]
    const { result, after, copy } = await compareWith(
      { records, setAside },
      full,
    )
    expect(result.sheet).toBeNull()
    expect(after.setAside).toEqual({ savedAt: SINCE })
    expect(copy).toEqual(COPIED)
  })

  describe("and a value differs, which no copy can hold", () => {
    const records = [
      item("personalEvent", EVENT, { ...DENTIST, description: "mine" }),
    ]
    const other = account(50, [
      stored("personalEvent", EVENT, 40, { ...DENTIST, description: "theirs" }),
    ])
    const difference = {
      kind: "personalEvent",
      record: EVENT,
      name: DENTIST.title,
      field: "description",
      onDevice: "mine",
      inAccount: "theirs",
    }

    it("shows it on a sheet that has nothing to add", async () => {
      const { result, after, copy } = await compareWith(
        { records, setAside },
        other,
      )
      expect(result.sheet).toMatchObject({
        account: "full",
        added: NOTHING,
        replaces: { savedAt: SINCE },
        notKept: [difference],
      })
      expect(result.differences).toEqual([difference])
      expect(after.setAside).toEqual({ savedAt: SINCE })
      expect(copy).toEqual(COPIED)
    })

    it("joins without a question when a copy will hold it", async () => {
      const { result, copy } = await compareWith({ records }, other)
      expect(result.sheet).toBeNull()
      expect(result.differences).toEqual([difference])
      expect(copy).toEqual(records)
    })

    it("does not show it on a sheet that has something else to add", async () => {
      const task = item("task", CLASS_TASK, { text: "Buy milk", position: "V" })
      const { result } = await compareWith(
        { records: [...records, task] },
        other,
      )
      expect(result.sheet).toMatchObject({ replaces: null, notKept: [] })
      expect(result.differences).toEqual([difference])
    })
  })

  it("is replaced by [Do not add], and the sheet has its date", async () => {
    const device = { records: FULL_PHONE, setAside }
    const { result, after, copy } = await compareWith(device, full, {
      choice: "doNotAdd",
    })
    expect(result.sheet?.replaces).toEqual({ savedAt: SINCE })
    expect(after.setAside).toEqual({ savedAt: NOW })
    expect(copy).toEqual(FULL_PHONE)
  })

  it("is replaced too before a new account, and the sheet says it", async () => {
    const device = { records: FULL_PHONE, setAside }
    const { result, copy } = await compareWith(device, null, {
      choice: "doNotAdd",
    })
    expect(result.sheet).toMatchObject({
      account: "notStarted",
      replaces: { savedAt: SINCE },
    })
    expect(copy).toEqual(FULL_PHONE)
  })

  it.each(["add", "doNotAdd"] as const)(
    "stays on a device that holds nothing, after `%s`",
    async (choice) => {
      const { result, after, copy } = await compareWith({ setAside }, null, {
        choice,
      })
      expect(result.sheet).toMatchObject({ replaces: null })
      expect(after.setAside).toEqual({ savedAt: SINCE })
      expect(copy).toEqual(COPIED)
    },
  )

  it("is not on the sheet when there is none", async () => {
    const { result } = await compareWith({ records: FULL_PHONE }, full)
    expect(result.sheet).toMatchObject({ account: "full", replaces: null })
  })
})
