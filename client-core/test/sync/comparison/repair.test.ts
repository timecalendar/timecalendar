import { describe, expect, it } from "vitest"
import { readHistory } from "../../../src/sync/comparison/history"
import type { LocalRecord, Restore } from "../../../src/sync/contract"
import {
  ACCOUNT,
  CALENDAR,
  CLASS_TASK,
  DENTIST,
  EPOCH,
  EVENT,
  field,
  FORMER_EPOCH,
  INFO,
  MONDAY,
  NEXT_EPOCH,
  OLDEST_EPOCH,
  REPORT,
  stored,
  storedCalendar,
} from "../examples/data"
import {
  account,
  BEFORE,
  compareWith,
  find,
  item,
  memory,
  row,
  rowsOf,
} from "./helpers"

const event = { kind: "personalEvent", record: EVENT }
const task = { kind: "task", record: CLASS_TASK }
const later = "2026-10-03T10:00:00Z"

/** The account came back to version 50, then went on. */
const restored = (
  version: number,
  records: Parameters<typeof account>[1],
  restores: Restore[] = [{ epoch: BEFORE, position: 50 }],
) =>
  account(version, records, {
    account: { id: ACCOUNT, epoch: EPOCH, version, restores },
  })

describe("the last version that both went through", () => {
  const at = (epoch: string, position: number): Restore => ({ epoch, position })
  const [a, b, c, d] = [OLDEST_EPOCH, FORMER_EPOCH, EPOCH, NEXT_EPOCH]

  it.each([
    {
      name: "one restore, the device had gone further",
      device: [at(a, 70)],
      server: [at(a, 50), at(c, 60)],
      common: 50,
      isAhead: true,
    },
    {
      name: "one restore, the device had not reached the backup",
      device: [at(a, 40)],
      server: [at(a, 50), at(c, 60)],
      common: 40,
      isAhead: false,
    },
    {
      name: "one restore, the device stood exactly at the backup",
      device: [at(a, 50)],
      server: [at(a, 50), at(c, 60)],
      common: 50,
      isAhead: false,
    },
    {
      name: "two restores missed, the second backup is newer than the first",
      device: [at(a, 70)],
      server: [at(a, 50), at(b, 60), at(c, 65)],
      common: 50,
      isAhead: true,
    },
    {
      name: "a restore seen, then a second one from an older backup",
      device: [at(a, 50), at(b, 70)],
      server: [at(a, 30), at(c, 80)],
      common: 30,
      isAhead: true,
    },
    {
      name: "a restore seen, then the same backup again",
      device: [at(a, 50), at(b, 70)],
      server: [at(a, 50), at(c, 55)],
      common: 50,
      isAhead: true,
    },
    {
      name: "a restore seen, then a backup made after it",
      device: [at(a, 50), at(b, 70)],
      server: [at(a, 50), at(b, 60), at(c, 60)],
      common: 60,
      isAhead: true,
    },
    {
      name: "the server went back to the epoch before the one of the device",
      device: [at(a, 50), at(b, 70)],
      server: [at(a, 80)],
      common: 50,
      isAhead: true,
    },
  ])("$name", ({ device, server, common, isAhead }) => {
    const side = (list: Restore[]) => {
      const last = list.at(-1)
      if (!last) throw new Error("A side has an epoch")
      return { ...last, restores: list.slice(0, -1) }
    }
    expect(
      readHistory(memory(side(device)), {
        account: ACCOUNT,
        count: 0,
        ...side(server),
      }),
    ).toEqual({
      isRestored: true,
      commonPoint: common,
      isAhead,
      isUnknown: false,
    })
  })

  it("is zero without an epoch in common: only what is missing is filled", () => {
    const device = memory({ ...at(a, 70), restores: [] })
    const download = {
      account: ACCOUNT,
      count: 0,
      ...at(d, 80),
      restores: [at(b, 50)],
    }
    expect(readHistory(device, download)).toEqual({
      isRestored: true,
      commonPoint: 0,
      isAhead: false,
      isUnknown: true,
    })
  })
})

describe("after a restore", () => {
  const note = { ...DENTIST, description: "Apporter la radio" }

  it("keeps a note held by one phone although another changed the event", async () => {
    const { result, after, sent } = await compareWith(
      {
        records: [item("personalEvent", EVENT, note)],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(60, [
        stored("personalEvent", EVENT, 20, DENTIST, {
          location: field("5 quai Nord", 60, later),
        }),
      ]),
    )

    expect(result.sheet).toBeNull()
    expect(rowsOf(after)).toEqual([
      { ...event, action: "set", fields: ["location"], at: null, seen: 50 },
      { ...event, action: "set", fields: ["description"], at: null, seen: 50 },
    ])
    expect(sent.results.map(({ status }) => status)).toEqual(["older", "ok"])
    expect(find(sent.records, event)?.fields).toEqual({
      ...note,
      location: "5 quai Nord",
    })
  })

  it("sends back each field whose value differs, cleared ones included", async () => {
    const { after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, {
            ...DENTIST,
            title: "Orthodontiste",
            location: null,
            exam: null,
          }),
        ],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, [
        stored("personalEvent", EVENT, 20, {
          ...DENTIST,
          description: "Apporter la radio",
          exam: "yes",
        }),
      ]),
    )

    expect(after.queue.map(({ fields }) => fields)).toEqual([
      ["title"],
      ["location"],
      ["exam"],
    ])
    expect(find(sent.records, event)?.fields).toEqual({
      ...DENTIST,
      title: "Orthodontiste",
      location: null,
      description: "Apporter la radio",
      exam: null,
    })
  })

  it("sends back an item that the backup did not have", async () => {
    const { after, sent } = await compareWith(
      {
        records: [
          item("task", CLASS_TASK, { ...REPORT, done: true }),
          item("personalEvent", EVENT, DENTIST),
        ],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, []),
    )

    expect(rowsOf(after)).toEqual([
      {
        ...event,
        action: "create",
        fields: ["title", "color", "time", "location"],
        at: null,
        seen: 50,
      },
      {
        ...task,
        action: "create",
        fields: ["owner", "text", "done", "position"],
        at: null,
        seen: 50,
      },
    ])
    expect(sent.count).toBe(2)
  })

  it("takes the server's value on a device that had not gone further", async () => {
    const { after, result } = await compareWith(
      {
        records: [item("personalEvent", EVENT, DENTIST)],
        memory: memory({ epoch: BEFORE, position: 40 }),
      },
      restored(50, [
        stored("personalEvent", EVENT, 45, { ...DENTIST, title: "Kiné" }),
      ]),
    )

    expect(after.queue).toEqual([])
    expect(result.differences).toEqual([])
    expect(find(after.records, event)?.fields?.["title"]).toBe("Kiné")
  })

  it("repairs from the oldest backup on a phone that missed two restores", async () => {
    // [A:50], [B:60] on the server. The phone stayed in A, at 70.
    const { after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, { ...DENTIST, title: "Orthodontiste" }),
        ],
        memory: memory({ epoch: OLDEST_EPOCH, position: 70 }),
      },
      restored(
        65,
        [
          stored("personalEvent", EVENT, 20, DENTIST, {
            location: field("5 quai Nord", 55, later),
          }),
        ],
        [
          { epoch: OLDEST_EPOCH, position: 50 },
          { epoch: FORMER_EPOCH, position: 60 },
        ],
      ),
    )

    expect(after.queue.map(({ seen }) => seen)).toEqual([50, 50])
    expect(find(sent.records, event)?.fields).toEqual({
      ...DENTIST,
      title: "Orthodontiste",
      location: "5 quai Nord",
    })
  })

  it("repairs a device that joined between two restores of older backups", async () => {
    // The device: [A:50], then B at 70. The server went back to 30 in A.
    const { after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, { ...DENTIST, title: "Orthodontiste" }),
        ],
        memory: memory({
          epoch: FORMER_EPOCH,
          position: 70,
          restores: [{ epoch: OLDEST_EPOCH, position: 50 }],
        }),
      },
      restored(
        80,
        [
          stored("personalEvent", EVENT, 20, DENTIST, {
            color: field("#C0392B", 40, later),
          }),
        ],
        [{ epoch: OLDEST_EPOCH, position: 30 }],
      ),
    )

    expect(after.queue.map(({ seen }) => seen)).toEqual([30, 30])
    // Written at 40 in the new epoch: newer than the backup of 30.
    expect(find(sent.records, event)?.fields).toEqual({
      ...DENTIST,
      title: "Orthodontiste",
      color: "#C0392B",
    })
  })

  it("only fills when no epoch is in common, and says what differs", async () => {
    const { result, after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, {
            ...DENTIST,
            title: "Orthodontiste",
            description: "Apporter la radio",
          }),
          item("task", CLASS_TASK, REPORT),
        ],
        memory: memory({ epoch: NEXT_EPOCH, position: 70 }),
      },
      restored(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )

    expect(result.differences).toEqual([
      {
        ...event,
        name: "Dentiste",
        field: "title",
        onDevice: "Orthodontiste",
        inAccount: "Dentiste",
      },
    ])
    expect(rowsOf(after)).toMatchObject([
      { ...event, fields: ["description"], at: null, seen: 0 },
      { ...task, action: "create", at: null, seen: 0 },
    ])
    expect(find(sent.records, event)?.fields).toEqual({
      ...DENTIST,
      description: "Apporter la radio",
    })
  })

  it("never sends the copy of a class again", async () => {
    const mark = { kind: "classMark", record: "aaaa" }
    const { after } = await compareWith(
      {
        records: [
          item("classMark", "aaaa", { class: { uid: "a" }, exam: "yes" }),
        ],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, [
        stored("classMark", "aaaa", 20, { class: { uid: "b" }, exam: "yes" }),
      ]),
    )
    expect(after.queue).toEqual([])
    expect(find(after.records, mark)?.fields?.["class"]).toEqual({ uid: "b" })
  })
})

describe("the rows of the queue", () => {
  const typed = { ...DENTIST, title: "Orthodontiste" }
  const records = [item("personalEvent", EVENT, typed)]

  it("sends again an edit accepted after the backup and not downloaded yet", async () => {
    // Accepted at 81 while the device was at 41, then a restore to 50.
    const { after, sent } = await compareWith(
      {
        records,
        queue: [row(event, "edit", ["title"], { seen: 41, accepted: 81 })],
        memory: memory({ epoch: BEFORE, position: 41 }),
      },
      restored(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )

    expect(after.queue).toEqual([
      row(event, "edit", ["title"], { seen: 41, accepted: null }),
    ])
    expect(find(sent.records, event)?.fields?.["title"]).toBe("Orthodontiste")
  })

  it("drops an accepted edit that the backup holds", async () => {
    const { after } = await compareWith(
      {
        records,
        queue: [row(event, "edit", ["title"], { seen: 41, accepted: 45 })],
        memory: memory({ epoch: BEFORE, position: 48 }),
      },
      restored(50, [stored("personalEvent", EVENT, 45, typed)]),
    )
    expect(after.queue).toEqual([])
  })

  it("keeps what its author changed again after the backup lost the first edit", async () => {
    // "Orthodontiste" was accepted at 60, then "Radio" was typed offline.
    const { after, sent } = await compareWith(
      {
        records: [item("personalEvent", EVENT, { ...DENTIST, title: "Radio" })],
        queue: [
          row(event, "second", ["title"], {
            at: later,
            seen: 60,
            replaces: ["first"],
          }),
        ],
        memory: memory({ epoch: BEFORE, position: 60 }),
      },
      restored(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )
    expect(after.queue).toEqual([
      row(event, "second", ["title"], {
        at: later,
        seen: 50,
        replaces: ["first"],
      }),
    ])
    expect(find(sent.records, event)?.fields?.["title"]).toBe("Radio")
  })

  it("leaves a waiting edit its id and its time, and lowers what it has seen", async () => {
    const { after, sent } = await compareWith(
      {
        records,
        queue: [row(event, "edit", ["title"], { seen: 65 })],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(55, [
        stored("personalEvent", EVENT, 20, DENTIST, {
          title: field("Kiné", 55, later),
        }),
      ]),
    )
    expect(after.queue).toEqual([row(event, "edit", ["title"], { seen: 50 })])
    // Typed on Monday, before the one of the account: the latest one stays.
    expect(sent.results[0]?.status).toBe("older")
  })

  it("leaves a field to its refused row", async () => {
    const queue = [
      row(event, "edit", ["title"], {
        refused: [{ field: "title", reason: "too_long" }],
      }),
    ]
    const { after } = await compareWith(
      {
        records,
        queue,
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )
    expect(after.queue).toEqual(queue)
    expect(find(after.records, event)?.fields?.["title"]).toBe("Orthodontiste")
  })

  it("creates a lost item before the edits that wait for it", async () => {
    const { after, sent } = await compareWith(
      {
        records,
        queue: [row(event, "edit", ["title"], { seen: 60 })],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, []),
    )
    expect(rowsOf(after)).toMatchObject([
      { action: "create", at: null },
      { action: "set", fields: ["title"], at: MONDAY },
    ])
    expect(sent.results.map(({ status }) => status)).toEqual(["ok", "ok"])
    expect(find(sent.records, event)?.fields).toEqual(typed)
  })

  it("completes a creation that the server accepted in part, then lost", async () => {
    // `color` was typed again later and accepted before the backup was lost.
    const { sent } = await compareWith(
      {
        records,
        queue: [
          row(event, "creation", ["title", "time"], {
            action: "create",
            seen: 40,
            accepted: 60,
          }),
        ],
        memory: memory({ epoch: BEFORE, position: 55 }),
      },
      restored(50, []),
    )
    expect(find(sent.records, event)?.fields).toEqual(typed)
  })

  it("gives no time to what a creation did not type", async () => {
    // A calendar added again names only `visible` and its new link.
    const calendar = { kind: "calendar", record: CALENDAR }
    const { after } = await compareWith(
      {
        records: [
          item(
            "calendar",
            CALENDAR,
            { name: "Info", visible: true },
            { calendar: INFO },
          ),
        ],
        queue: [row(calendar, "again", ["visible"], { action: "create" })],
        memory: memory({ epoch: BEFORE, position: 55 }),
      },
      restored(50, []),
    )
    expect(after.queue).toMatchObject([
      { action: "create", fields: ["name", "visible"], at: null },
      {
        action: "set",
        fields: ["visible"],
        at: MONDAY,
        replaces: ["again"],
      },
    ])
    expect(find(after.records, calendar)?.calendar).toEqual(INFO)
  })

  it.each([
    { wrote: ["visible", "color"], edits: [["visible"], ["color"]] },
    // The server had later values for all of it: only the link was new.
    { wrote: [], edits: [] },
  ])(
    "sends $wrote.length values of an earlier creation, each alone",
    async ({ wrote, edits }) => {
      const calendar = { kind: "calendar", record: CALENDAR }
      const fields = { name: "Info", color: "#C2410C", visible: true }
      const { after, sent } = await compareWith(
        {
          records: [item("calendar", CALENDAR, fields, { calendar: INFO })],
          queue: [
            row(calendar, "again", wrote, { action: "create", accepted: 60 }),
          ],
          memory: memory({ epoch: BEFORE, position: 55 }),
        },
        restored(50, []),
      )
      const [creation, ...others] = after.queue
      expect(creation).toMatchObject({ action: "create", at: null })
      expect(others.map((one) => one.fields)).toEqual(edits)
      expect(others.every(({ action }) => action === "set")).toBe(true)
      expect(find(sent.records, calendar)?.fields).toEqual(fields)
    },
  )

  it("creates a mark again whose only value waits to be sent", async () => {
    // Known by its id only: it has no copy of the class.
    const mark = { kind: "classMark", record: "ade:4211" }
    const { after, sent } = await compareWith(
      {
        records: [item("classMark", mark.record, { exam: "yes" })],
        queue: [row(mark, "edit", ["exam"], { seen: 60 })],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, []),
    )
    expect(after.queue).toMatchObject([
      { action: "create", fields: ["exam"], at: null },
      { action: "set", fields: ["exam"], at: MONDAY },
    ])
    expect(sent.results.map(({ status }) => status)).toEqual(["ok", "ok"])
  })

  it("gives a link that waits alone with a value that replaces nothing", async () => {
    const calendar = { kind: "calendar", record: CALENDAR }
    const { after, sent } = await compareWith(
      {
        records: [
          item(
            "calendar",
            CALENDAR,
            { name: "Info", visible: true },
            { calendar: INFO },
          ),
        ],
        queue: [row(calendar, "again", [], { action: "create" })],
        // No epoch in common: the account keeps its values.
        memory: memory({ epoch: OLDEST_EPOCH, position: 55 }),
      },
      restored(50, [
        storedCalendar(CALENDAR, 20, { name: "Licence", visible: true }, null),
      ]),
    )
    expect(after.queue).toMatchObject([
      { action: "create", fields: ["visible"], at: null, seen: 0 },
    ])
    expect(find(after.records, calendar)).toMatchObject({
      fields: { name: "Licence" },
      calendar: INFO,
    })
    expect(sent.results.map(({ status }) => status)).toEqual(["ok"])
    expect(find(sent.records, calendar)?.calendar).toEqual(INFO)
  })

  it.each<[string, LocalRecord["fields"], string]>([
    ["nothing but a name", { name: "Info" }, "name"],
    ["a name and a colour", { name: "Info", color: "#112233" }, "color"],
  ])("gives the link of a calendar that has %s", async (_, fields, value) => {
    const calendar = { kind: "calendar", record: CALENDAR }
    const { after, sent } = await compareWith(
      {
        records: [item("calendar", CALENDAR, fields, { calendar: INFO })],
        queue: [row(calendar, "again", [], { action: "create" })],
        memory: memory({ epoch: OLDEST_EPOCH, position: 55 }),
      },
      restored(50, [
        storedCalendar(
          CALENDAR,
          20,
          { name: "Licence", visible: true, color: "#445566" },
          null,
        ),
      ]),
    )
    expect(after.queue).toMatchObject([
      { action: "create", fields: [value], at: null, seen: 0 },
    ])
    expect(find(sent.records, calendar)).toMatchObject({
      fields: { name: "Licence", visible: true, color: "#445566" },
      calendar: INFO,
    })
  })

  it("keeps the creation that was accepted beside a later one", async () => {
    // Same epoch: the first link was accepted at 60, the download ends at 50.
    const calendar = { kind: "calendar", record: CALENDAR }
    const fields = { name: "Info", visible: true }
    const queue = [
      row(calendar, "first", ["name", "visible"], {
        action: "create",
        accepted: 60,
      }),
      row(calendar, "second", ["visible"], { action: "create" }),
    ]
    const { after } = await compareWith(
      {
        records: [item("calendar", CALENDAR, fields, { calendar: INFO })],
        queue,
        memory: memory({ position: 41 }),
      },
      account(50, [storedCalendar(CALENDAR, 20, fields, null)]),
    )
    expect(after.queue).toEqual(queue)
  })

  it("keeps the calendar of a link accepted after the last page", async () => {
    // Same epoch: accepted at 60, while the download ends at 50.
    const calendar = { kind: "calendar", record: CALENDAR }
    const fields = { name: "Info", visible: true }
    const { after } = await compareWith(
      {
        records: [item("calendar", CALENDAR, fields, { calendar: INFO })],
        queue: [
          row(calendar, "again", ["visible"], {
            action: "create",
            accepted: 60,
          }),
        ],
        memory: memory(),
      },
      account(50, [
        { ...stored("calendar", CALENDAR, 20, fields), calendar: null },
      ]),
    )
    expect(find(after.records, calendar)?.calendar).toEqual(INFO)
  })

  it("does not take back an edit accepted after the last page", async () => {
    // Same epoch: accepted at 60, while the download ends at 50.
    const queue = [row(event, "edit", ["title"], { accepted: 60 })]
    const { after, again } = await compareWith(
      { records, queue, memory: memory() },
      account(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )
    expect(after.queue).toEqual(queue)
    expect(find(after.records, event)?.fields?.["title"]).toBe("Orthodontiste")
    expect(again.add).toEqual([])
  })

  it("waits for the page of an item accepted after the last one", async () => {
    const creation = row(event, "creation", ["title", "color", "time"], {
      action: "create",
      accepted: 60,
    })
    const { after } = await compareWith(
      { records, queue: [creation], memory: memory() },
      account(50, []),
    )
    expect(after.queue).toEqual([creation])
    expect(after.records).toEqual(records)
  })

  it("sends nothing more for an item whose creation was refused", async () => {
    const creation = row(event, "creation", ["title", "time"], {
      action: "create",
      refused: [{ field: null, reason: "account_full" }],
    })
    const { after } = await compareWith(
      { records, queue: [creation], memory: memory() },
      account(50, []),
    )
    expect(after.queue).toEqual([creation])
  })

  it("does not send an edit whose field is gone from the device", async () => {
    const { after } = await compareWith(
      {
        records,
        queue: [row(event, "edit", ["description"])],
        memory: memory(),
      },
      account(50, [
        stored("personalEvent", EVENT, 20, { ...typed, description: "Radio" }),
      ]),
    )
    expect(after.queue).toEqual([])
    expect(find(after.records, event)?.fields?.["description"]).toBe("Radio")
  })

  it("does not send an edit whose text is gone from the device", async () => {
    const { after, sent } = await compareWith(
      {
        records: [],
        queue: [row(event, "edit", ["title"])],
        memory: memory(),
      },
      account(50, [stored("personalEvent", EVENT, 20, DENTIST)]),
    )
    expect(after.queue).toEqual([])
    expect(find(after.records, event)?.fields).toEqual(DENTIST)
    expect(find(sent.records, event)?.fields).toEqual(DENTIST)
  })
})

describe("without a restore", () => {
  it("fills what is missing on each side and takes the account's values", async () => {
    // A count that differs, or an update that knows a new field.
    const { result, after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, {
            title: "Orthodontiste",
            color: DENTIST.color,
            time: DENTIST.time,
            description: "Apporter la radio",
          }),
        ],
        memory: memory({ position: 40 }),
      },
      account(50, [
        stored("personalEvent", EVENT, 45, DENTIST),
        stored("task", CLASS_TASK, 46, REPORT),
      ]),
    )
    expect(result.sheet).toBeNull()
    expect(rowsOf(after)).toEqual([
      { ...event, action: "set", fields: ["description"], at: null, seen: 50 },
    ])
    expect(find(after.records, event)?.fields).toEqual({
      ...DENTIST,
      description: "Apporter la radio",
    })
    expect(find(after.records, task)?.fields).toEqual(REPORT)
    expect(sent.count).toBe(2)
  })

  it("keeps a cleared field cleared, on either side", async () => {
    const { after, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, { ...DENTIST, description: null }),
        ],
        memory: memory(),
      },
      account(50, [
        stored("personalEvent", EVENT, 45, { ...DENTIST, location: null }),
      ]),
    )
    const expected = { ...DENTIST, location: null, description: null }
    expect(find(after.records, event)?.fields).toEqual(expected)
    expect(find(sent.records, event)?.fields).toEqual(expected)
  })

  it("keeps what a newer app wrote, and holds it back", async () => {
    const { after, again, sent } = await compareWith(
      {
        records: [
          item("personalEvent", EVENT, { ...DENTIST, mood: "calm" }),
          item("deck", "deck-1", { cards: 3 }),
        ],
        queue: [row({ kind: "deck", record: "deck-1" }, "newer", ["cards"])],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      restored(50, [
        stored("personalEvent", EVENT, 20, { ...DENTIST, place: 4 }),
        stored("deck", "deck-2", 21, { cards: 8 }),
      ]),
    )
    // The account lacks the deck, so an edit of it alone would mean nothing there.
    expect(
      after.queue.map(({ id, action, fields, at }) => [id, action, fields, at]),
    ).toEqual([
      ["new-1", "set", ["mood"], null],
      ["new-2", "create", ["cards"], null],
      ["newer", "set", ["cards"], MONDAY],
    ])
    expect(sent.results).toEqual([])
    expect(after.records).toEqual(
      expect.arrayContaining([
        item("personalEvent", EVENT, { ...DENTIST, mood: "calm", place: 4 }),
        item("deck", "deck-1", { cards: 3 }),
        item("deck", "deck-2", { cards: 8 }),
      ]),
    )
    expect(again.add).toEqual([])
  })
})
