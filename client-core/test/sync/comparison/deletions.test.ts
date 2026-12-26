import { describe, expect, it } from "vitest"
import type { Fields, OfferedText } from "../../../src/sync/contract"
import {
  ACCOUNT,
  CALENDAR,
  CLASS_TASK,
  DENTIST,
  EPOCH,
  EVENT,
  EVENT_TASK,
  id,
  INFO,
  NEXT_EPOCH,
  NOW,
  REPORT,
  stored,
  VITALE,
} from "../examples/data"
import type { StoredRecord } from "../examples"
import { account, BEFORE, compareWith, item, memory, row } from "./helpers"

const OTHER_TASK = id("a", 5)
const event = { kind: "personalEvent", record: EVENT }
const eventTask = { kind: "task", record: EVENT_TASK }
const task = { kind: "task", record: CLASS_TASK }

const marker = (
  { kind, record }: { kind: string; record: string },
  version: number,
  discarded?: OfferedText["fields"],
  discardedVersions?: Readonly<Record<string, number>>,
): StoredRecord => ({
  kind,
  record,
  version,
  deleted: true,
  ...(discarded && { discarded }),
  ...(discardedVersions && { discardedVersions }),
})

const offer = (
  { kind, record }: { kind: string; record: string },
  fields: OfferedText["fields"],
  rest: Partial<OfferedText> = {},
): OfferedText => ({
  kind,
  record,
  fields,
  tasks: [],
  deletedHere: false,
  offeredAt: NOW,
  closed: false,
  restored: false,
  ...rest,
})

const onDevice = [
  item("personalEvent", EVENT, DENTIST),
  item("task", EVENT_TASK, VITALE),
  item("task", CLASS_TASK, REPORT),
]
const restoredAccount = (records: StoredRecord[]) =>
  account(60, records, {
    account: {
      id: ACCOUNT,
      epoch: EPOCH,
      version: 60,
      restores: [{ epoch: BEFORE, position: 50 }],
    },
  })

describe("an item that the account deleted", () => {
  it("goes away, without a word when nothing was typed since", async () => {
    const { after } = await compareWith(
      { records: onDevice, memory: memory() },
      account(55, [marker(event, 55), marker(eventTask, 54), marker(task, 53)]),
    )
    expect(after.records).toEqual([])
    expect(after.offers).toEqual([])
  })

  it("is offered back with all its tasks when an edit was waiting", async () => {
    const { after } = await compareWith(
      {
        records: onDevice,
        queue: [row(eventTask, "edit", ["text"])],
        memory: memory(),
      },
      account(55, [
        marker(event, 55),
        marker(eventTask, 54),
        stored("task", CLASS_TASK, 20, REPORT),
      ]),
    )
    expect(after.offers).toEqual([
      offer(event, DENTIST, { tasks: [item("task", EVENT_TASK, VITALE)] }),
    ])
    expect(after.records).toEqual([item("task", CLASS_TASK, REPORT)])
    expect(after.queue).toEqual([])
  })

  it("takes a task that the account never knew with its event", async () => {
    const { after } = await compareWith(
      {
        records: onDevice.slice(0, 2),
        queue: [
          row(eventTask, "creation", ["owner", "text", "done", "position"], {
            action: "create",
          }),
        ],
        memory: memory(),
      },
      account(55, [marker(event, 55)]),
    )
    expect(after.records).toEqual([])
    expect(after.offers).toEqual([
      offer(event, DENTIST, { tasks: [item("task", EVENT_TASK, VITALE)] }),
    ])
  })

  it("offers the last text of the account beside one that is only sent back", async () => {
    const compareRow = async (at: string | null, title = 50) => {
      const { after, result } = await compareWith(
        {
          records: [item("personalEvent", EVENT, DENTIST)],
          queue: [row(event, "sent", ["title"], { at })],
          memory: memory(),
        },
        account(55, [
          marker(event, 55, { ...DENTIST, title: "Kiné" }, { title }),
        ]),
      )
      expect(result.differences).toEqual([])
      return after.offers.map(({ fields }) => fields["title"])
    }
    // Nothing says which was typed last, and the restore took this one.
    expect(await compareRow(null)).toEqual([DENTIST["title"], "Kiné"])
    expect(await compareRow(NOW)).toEqual([DENTIST["title"]])
    // This device had not received the other text when this one was typed.
    expect(await compareRow(NOW, 51)).toEqual([DENTIST["title"], "Kiné"])
  })

  it("does the same for a value that only an update can send", async () => {
    const { after } = await compareWith(
      {
        records: [item("personalEvent", EVENT, { ...DENTIST, later: "here" })],
        queue: [row(event, "held", ["later"], { at: null })],
        memory: memory(),
      },
      account(55, [marker(event, 55, { ...DENTIST, later: "there" })]),
    )
    const values = after.offers.map(({ fields }) => fields["later"])
    expect(values).toEqual(["here", "there"])
  })

  it.each(["later", "description"])(
    "offers nothing for %s, which was only cleared and waits",
    async (name) => {
      const offerFor = async (discarded?: Fields) => {
        const cleared = { ...DENTIST, [name]: null }
        const { after } = await compareWith(
          {
            records: [item("personalEvent", EVENT, cleared)],
            queue: [row(event, "held", [name], { at: null })],
            memory: memory(),
          },
          account(55, [marker(event, 55, discarded)]),
        )
        expect(after.queue).toEqual([])
        expect(after.records).toEqual([])
        return after.offers.map(({ fields }) => fields["title"])
      }
      expect(await offerFor()).toEqual([])
      expect(await offerFor({ ...DENTIST, title: "Kiné" })).toEqual(["Kiné"])
    },
  )

  it.each([
    { how: "deleted alone", ref: task, fields: REPORT, gone: task },
    { how: "of a deleted event", ref: eventTask, fields: VITALE, gone: event },
  ])(
    "offers a new task $how only with a text",
    async ({ ref, fields, gone }) => {
      const textsFor = async (text: string | null) => {
        const { after } = await compareWith(
          {
            records: [
              item("personalEvent", EVENT, DENTIST),
              item("task", ref.record, { ...fields, text }),
            ],
            queue: [row(ref, "new", Object.keys(fields), { action: "create" })],
            memory: memory(),
          },
          account(55, [marker(gone, 55)]),
        )
        return after.offers
          .flatMap((one) => [one, ...one.tasks])
          .flatMap((one) => (one.kind === "task" ? [one.fields["text"]] : []))
      }
      expect(await textsFor("typed here")).toEqual(["typed here"])
      expect(await textsFor("")).toEqual([])
      expect(await textsFor(null)).toEqual([])
    },
  )

  it("counts a creation that waits, also when it names only empty values", async () => {
    const offerFor = async (action: "create" | "set") => {
      const { after } = await compareWith(
        {
          records: [item("personalEvent", EVENT, { ...DENTIST, later: null })],
          queue: [row(event, "held", ["later"], { action, at: null })],
          memory: memory(),
        },
        account(55, [marker(event, 55)]),
      )
      return after.offers.map(({ fields }) => fields["title"])
    }
    expect(await offerFor("create")).toEqual([DENTIST["title"]])
    expect(await offerFor("set")).toEqual([])
  })

  it("keeps an item of a newer kind that a student cleared, and not one that is only sent back", async () => {
    const note = { kind: "note", record: EVENT }
    const keep = async (at: string | null) => {
      const { after } = await compareWith(
        {
          records: [item("note", EVENT, { text: null })],
          queue: [row(note, "cleared", ["text"], { at })],
          memory: memory(),
        },
        account(55, [marker(note, 55)]),
      )
      return after.records
    }
    expect(await keep(NOW)).toEqual([item("note", EVENT, { text: null })])
    expect(await keep(null)).toEqual([])
  })

  it("offers the texts of deletions it had not heard of, even with empty tables", async () => {
    const texts = [
      marker(event, 45, DENTIST),
      marker(task, 55, REPORT),
      marker(eventTask, 56),
    ]
    const { after } = await compareWith(
      { memory: memory({ position: 50 }) },
      account(56, texts),
    )
    expect(after.offers).toEqual([offer(task, REPORT)])
  })

  it("takes the line of a task that was on another event, when both have its text", async () => {
    const before = { ...VITALE, owner: { personalEvent: id("e", 9) } }
    const offerWith = async (text: string) => {
      const { after } = await compareWith(
        {
          offers: [offer(eventTask, { ...before, text })],
          memory: memory({ position: 50 }),
        },
        account(56, [
          marker(event, 55, DENTIST),
          marker(eventTask, 56, VITALE),
        ]),
      )
      return after.offers
    }
    const line = offer(event, DENTIST, {
      tasks: [item("task", EVENT_TASK, VITALE)],
    })
    expect(await offerWith(VITALE.text)).toEqual([line])
    const other = "Prendre un parapluie"
    expect(await offerWith(other)).toEqual([
      offer(eventTask, { ...before, text: other }),
      line,
    ])
  })

  describe("a task that was offered alone, when its old event is gone too", () => {
    const old = { kind: "personalEvent", record: id("e", 9) }
    const before = { ...VITALE, owner: { personalEvent: old.record } }
    const closed = offer(old, { title: "Old" }, { closed: true })
    const offerWith = async (text: string, last: Fields, position = 50) => {
      const { after } = await compareWith(
        {
          offers: [closed, offer(eventTask, { ...before, text })],
          memory: memory({ position }),
        },
        account(57, [
          marker(event, 55, DENTIST),
          marker(eventTask, 56, last),
          marker(old, 57),
        ]),
      )
      return after.offers.map(({ record, closed, tasks }) => ({
        record,
        closed,
        texts: tasks.map(({ fields }) => fields["text"]),
      }))
    }

    it("is only with the event that it moved to, and the old one stays closed", async () => {
      expect(await offerWith(VITALE.text, VITALE)).toEqual([
        { record: old.record, closed: true, texts: [] },
        { record: EVENT, closed: false, texts: [VITALE.text] },
      ])
    })

    it("goes with the old one when it had another text there", async () => {
      expect(await offerWith("Autre", VITALE)).toEqual([
        { record: old.record, closed: false, texts: ["Autre"] },
        { record: EVENT, closed: false, texts: [VITALE.text] },
      ])
    })

    it("goes with the old one when it never moved", async () => {
      expect(await offerWith(VITALE.text, before, 57)).toEqual([
        { record: old.record, closed: false, texts: [VITALE.text] },
      ])
    })
  })

  it("offers nothing of the account to a phone that joins empty", async () => {
    const { after } = await compareWith(
      {},
      account(56, [marker(task, 55, REPORT)]),
    )
    expect(after.offers).toEqual([])
  })

  it("offers the text that the deletion had not seen", async () => {
    const other = { ...VITALE, text: "Demander une facture" }
    const { after } = await compareWith(
      { records: onDevice.slice(0, 2), memory: memory() },
      account(55, [
        marker(event, 55, { ...DENTIST, description: "Étage 2" }),
        marker(eventTask, 56, VITALE),
        marker({ kind: "task", record: OTHER_TASK }, 57, other),
      ]),
    )
    expect(after.offers).toEqual([
      offer(
        event,
        { ...DENTIST, description: "Étage 2" },
        {
          tasks: [
            item("task", EVENT_TASK, VITALE),
            item("task", OTHER_TASK, other),
          ],
        },
      ),
    ])
  })

  it.each<{ says: string; text?: number; both: boolean }>([
    { says: "had seen", text: 50, both: false },
    { says: "had not seen", text: 51, both: true },
    { says: "cannot tell, as the server is older", both: true },
  ])(
    "offers the text typed here, and the one of the account that this device $says: $both",
    async ({ text, both }) => {
      const mine = { ...REPORT, text: "Rendre le TP lundi" }
      const theirs = { ...REPORT, done: true }
      const versions = text === undefined ? undefined : { done: 55, text }
      const { after } = await compareWith(
        {
          records: [item("task", CLASS_TASK, mine)],
          queue: [row(task, "edit", ["text"])],
          memory: memory(),
        },
        account(55, [marker(task, 55, theirs, versions)]),
      )
      const isOfItem = ({ record }: OfferedText) => record === CLASS_TASK
      expect(after.offers.filter(isOfItem)).toEqual([
        offer(task, both ? theirs : { ...mine, done: true }),
      ])
      const beside = after.offers.filter((one) => !isOfItem(one))
      expect(beside.map(({ fields }) => fields)).toEqual(both ? [mine] : [])
    },
  )

  it("adds open offers of its tasks to the one of the event", async () => {
    const { after } = await compareWith(
      {
        records: [item("personalEvent", EVENT, DENTIST)],
        queue: [row(event, "edit", ["title"])],
        offers: [
          offer(eventTask, VITALE, { offeredAt: "2026-10-01T08:00:00Z" }),
        ],
        memory: memory(),
      },
      account(55, [marker(event, 55), marker(eventTask, 40)]),
    )
    expect(after.offers).toEqual([
      offer(event, DENTIST, { tasks: [item("task", EVENT_TASK, VITALE)] }),
    ])
  })

  it("adds a text to a line that was brought back, which is listed again", async () => {
    const { after } = await compareWith(
      {
        records: [item("task", CLASS_TASK, { ...REPORT, text: "Typed" })],
        queue: [row(task, "edit", ["text"])],
        offers: [offer(task, REPORT, { closed: true, restored: true })],
        memory: memory(),
      },
      account(55, [marker(task, 55)]),
    )
    expect(after.offers).toHaveLength(2)
    expect(after.offers.filter(({ restored }) => restored)).toEqual([])
  })

  it("is offered, although nothing was typed in it, when a task of it is", async () => {
    const { after } = await compareWith(
      {
        records: onDevice.slice(0, 1),
        offers: [offer(eventTask, VITALE)],
        memory: memory(),
      },
      account(55, [marker(eventTask, 51), marker(event, 55)]),
    )
    expect(after.records).toEqual([])
    expect(after.offers).toEqual([
      offer(event, DENTIST, { tasks: [item("task", EVENT_TASK, VITALE)] }),
    ])
  })

  it("leaves out a task that was deleted for itself before its event", async () => {
    const other = { kind: "task", record: OTHER_TASK }
    const { after } = await compareWith(
      {
        records: onDevice.slice(0, 2),
        queue: [row(event, "edit", ["title"])],
        memory: memory(),
      },
      account(55, [
        marker(eventTask, 40),
        marker(other, 41, { ...VITALE, text: "Demander une facture" }),
        marker(event, 55),
      ]),
    )
    expect(after.offers).toEqual([offer(event, DENTIST)])
  })

  it("is offered with what the account threw away, and the other text is said", async () => {
    const { result, after } = await compareWith(
      { records: [item("task", CLASS_TASK, REPORT)] },
      account(55, [marker(task, 55, { ...REPORT, text: "Rendre le TP 2" })]),
    )
    expect(after.offers).toEqual([
      offer(task, { ...REPORT, text: "Rendre le TP 2" }),
    ])
    expect(result.differences).toEqual([
      {
        ...task,
        name: "Rendre le TP 2",
        field: "text",
        onDevice: REPORT.text,
        inAccount: "Rendre le TP 2",
      },
    ])
  })

  it("is offered after a restore without an epoch in common", async () => {
    const { after } = await compareWith(
      {
        records: [item("task", CLASS_TASK, REPORT)],
        memory: memory({ epoch: NEXT_EPOCH, position: 70 }),
      },
      restoredAccount([marker(task, 45)]),
    )
    expect(after.offers).toEqual([offer(task, REPORT)])
  })

  it("keeps a text that only a line holds beside the one of the account", async () => {
    const mine = { ...DENTIST, title: "Dentiste, typed here" }
    const { after } = await compareWith(
      {
        records: [],
        offers: [
          offer(event, mine, {
            tasks: [item("task", EVENT_TASK, { ...VITALE, text: "mine" })],
            offeredAt: "2026-10-01T08:00:00Z",
          }),
        ],
        memory: memory(),
      },
      account(56, [marker(event, 55, DENTIST), marker(eventTask, 56, VITALE)]),
    )
    const [line, earlier] = after.offers
    expect(after.offers).toHaveLength(2)
    expect(line).toMatchObject({ ...event, fields: DENTIST, offeredAt: NOW })
    expect(line?.tasks.map(({ fields }) => fields["text"])).toEqual([
      VITALE["text"],
      "mine",
    ])
    expect(earlier).toEqual(
      offer({ kind: "personalEvent", record: earlier?.record ?? "" }, mine, {
        offeredAt: "2026-10-01T08:00:00Z",
      }),
    )
    expect(earlier?.record).not.toBe(EVENT)
  })

  it("opens a new line for a new text when the line was closed", async () => {
    const closed = offer(task, REPORT, { closed: true })
    const { after } = await compareWith(
      { records: [], offers: [closed], memory: memory() },
      account(55, [marker(task, 55, { ...REPORT, text: "Rendre le TP 2" })]),
    )
    expect(
      after.offers.map(({ fields, closed: isClosed }) => [
        fields["text"],
        isClosed,
      ]),
    ).toEqual([
      ["Rendre le TP 2", false],
      [REPORT["text"], true],
    ])
  })

  it("leaves a line that was closed closed", async () => {
    const closed = offer(task, REPORT, {
      closed: true,
      offeredAt: "2026-10-01T08:00:00Z",
    })
    const { after } = await compareWith(
      {
        records: [item("task", CLASS_TASK, REPORT)],
        queue: [row(task, "edit", ["done"])],
        offers: [closed],
        memory: memory(),
      },
      account(55, [marker(task, 55)]),
    )
    expect(after.offers).toEqual([closed])
  })

  it("says what this device deleted without having seen the last text", async () => {
    const { after } = await compareWith(
      {
        records: [],
        queue: [row(task, "deletion", [], { action: "delete" })],
        memory: memory(),
      },
      account(55, [marker(task, 55, REPORT)]),
    )
    expect(after.offers).toEqual([offer(task, REPORT, { deletedHere: true })])
    expect(after.queue).toEqual([])
  })

  it("is offered when joining: the deletion never knew this text", async () => {
    const { result, after } = await compareWith(
      { records: [item("task", CLASS_TASK, REPORT)] },
      account(55, [marker(task, 55)]),
    )
    expect(result.sheet).toBeNull()
    expect(after.records).toEqual([])
    expect(after.offers).toEqual([offer(task, REPORT)])
  })

  it.each([
    {
      name: "newer than the backup",
      version: 60,
      position: 70,
      isOffered: true,
    },
    {
      name: "older than the backup",
      version: 45,
      position: 70,
      isOffered: false,
    },
    {
      name: "and the device had not gone further",
      version: 60,
      position: 40,
      isOffered: false,
    },
  ])("after a restore, $name", async ({ version, position, isOffered }) => {
    const { after } = await compareWith(
      {
        records: [item("task", CLASS_TASK, REPORT)],
        memory: memory({ epoch: BEFORE, position }),
      },
      restoredAccount([marker(task, version)]),
    )
    expect(after.records).toEqual([])
    expect(after.offers).toEqual(isOffered ? [offer(task, REPORT)] : [])
  })
})

describe("an item that this device deleted", () => {
  it("does not come back while its deletion waits, nor do its tasks", async () => {
    const queue = [row(event, "deletion", [], { action: "delete" })]
    const { after, sent } = await compareWith(
      { queue, memory: memory() },
      account(55, [
        stored("personalEvent", EVENT, 40, DENTIST),
        stored("task", EVENT_TASK, 41, VITALE),
        stored("task", CLASS_TASK, 42, REPORT),
      ]),
    )
    expect(after.records).toEqual([item("task", CLASS_TASK, REPORT)])
    expect(after.queue).toEqual(queue)
    expect(sent.count).toBe(1)
  })

  it("is deleted again when the restore lost the deletion", async () => {
    const { after, sent } = await compareWith(
      {
        queue: [
          row(task, "deletion", [], {
            action: "delete",
            accepted: 65,
            seen: 60,
          }),
        ],
        memory: memory({ epoch: BEFORE, position: 60 }),
      },
      restoredAccount([stored("task", CLASS_TASK, 20, REPORT)]),
    )
    expect(after.queue).toMatchObject([{ accepted: null, seen: 50 }])
    expect(after.records).toEqual([])
    expect(sent.count).toBe(0)
  })

  it("can come back when the deletion was finished, as decided", async () => {
    const { after } = await compareWith(
      { memory: memory({ epoch: BEFORE, position: 70 }) },
      restoredAccount([stored("task", CLASS_TASK, 20, REPORT)]),
    )
    expect(after.records).toEqual([item("task", CLASS_TASK, REPORT)])
  })
})

it("never removes what the account only lacks", async () => {
  const { after, sent } = await compareWith(
    { records: onDevice, memory: memory() },
    account(50, []),
  )
  expect(after.records).toEqual(onDevice)
  expect(sent.count).toBe(3)
})

it("offers nothing back for a calendar, and takes it off the list", async () => {
  const calendar = { kind: "calendar", record: CALENDAR }
  const { after } = await compareWith(
    {
      records: [
        item(
          "calendar",
          CALENDAR,
          { name: "Mon groupe", visible: true },
          { calendar: INFO },
        ),
      ],
      queue: [row(calendar, "rename", ["name"])],
      memory: memory(),
    },
    account(55, [marker(calendar, 55)]),
  )
  expect(after.records).toEqual([])
  expect(after.offers).toEqual([])
  expect(after.queue).toEqual([])
})
