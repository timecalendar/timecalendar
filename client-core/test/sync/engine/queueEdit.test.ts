import { describe, expect, it } from "vitest"
import type { QueueEdit, QueueRow } from "../../../src/sync/contract"
import { queueEdit } from "../../../src/sync/engine"
import { createMemoryStorage, STORAGE_CASES } from "../../../src/sync/testing"
import { event, EVENT, iso, MEMORY, NOW, row, setTitle, task } from "./device"

type Context = Parameters<QueueEdit>[1]

const withContext = (more: Partial<Context>): Context => {
  let ids = 0
  return {
    memory: MEMORY,
    rows: [],
    records: [event()],
    offers: [],
    now: iso(NOW),
    newId: () => `new-${++ids}`,
    ...more,
  }
}
const rowsOf = (operations: ReturnType<QueueEdit>): readonly QueueRow[] =>
  operations.flatMap((one) => (one.do === "queue" ? [one.row] : []))

describe("queueEdit in the storage in memory", () => {
  it.each(STORAGE_CASES)("$name", async ({ run }) => {
    for (const keeps of ["nothing", "device"] as const) {
      let isFailing = false
      const storage = createMemoryStorage({
        keeps,
        queueEdit,
        newId: () => crypto.randomUUID(),
        beforeWrite: (operation) => {
          if (isFailing && operation.do === "queue")
            throw new Error("Disk full")
        },
      })
      await run({
        storage,
        save: storage.save,
        failQueueWrites: (fails) => {
          isFailing = fails
          return Promise.resolve()
        },
        reopen: () => Promise.resolve(storage),
      })
    }
  })
})

describe("queueEdit", () => {
  const REFUSED = [{ field: "title", reason: "too_long" }] as const

  it("names one field in each row, with a time and what the device had seen", () => {
    const rows = rowsOf(
      queueEdit(
        {
          do: "change",
          kind: "personalEvent",
          record: EVENT,
          fields: { title: "a", color: "#000000" },
        },
        withContext({}),
      ),
    )
    expect(rows).toEqual([
      row({ id: "new-1", fields: ["title"] }),
      row({ id: "new-2", fields: ["color"] }),
    ])
  })

  it("counts its own accepted version as seen, for that field only", () => {
    const rows = [row({ id: "old", accepted: 81 })]
    const [title] = rowsOf(queueEdit(setTitle("a"), withContext({ rows })))
    expect(title).toMatchObject({ seen: 81, replaces: ["old"] })
    const color = {
      do: "change",
      kind: "personalEvent",
      record: EVENT,
      fields: { color: "#000000" },
    } as const
    const [other] = rowsOf(queueEdit(color, withContext({ rows })))
    expect(other).toMatchObject({ seen: 41, replaces: [] })
  })

  // `MEMORY` is at 41, and the screen keeps what waits.
  it.each([
    ["one that waits", { seen: 7 }, 7],
    ["one that was refused", { seen: 7, refused: REFUSED }, 7],
    ["one whose page did not come", { seen: 7, accepted: 42 }, 42],
    ["one whose page came", { seen: 7, accepted: 12 }, 41],
    ["a creation that waits", { action: "create", seen: 7 }, 7],
    ["one of another field", { fields: ["color"], seen: 7 }, 41],
  ] as const)("typed over %s, says what the screen showed", (_, more, seen) => {
    const rows = [row({ id: "first", ...more })]
    const [title] = rowsOf(queueEdit(setTitle("a"), withContext({ rows })))
    expect(title).toMatchObject({ at: iso(NOW), seen })
  })

  it("never names a creation that waits", () => {
    const rows = [row({ id: "creation", action: "create", fields: ["title"] })]
    const operations = queueEdit(setTitle("a"), withContext({ rows }))
    expect(operations).toEqual([
      { do: "queue", row: row({ id: "new-1", replaces: [] }) },
    ])
  })

  it("keeps the last 500 ids of a field edited for a long time", () => {
    const replaces = Array.from({ length: 700 }, (_, n) => `edit-${n}`)
    const rows = [row({ id: "last", replaces })]
    const [title] = rowsOf(queueEdit(setTitle("a"), withContext({ rows })))
    expect(title?.replaces).toHaveLength(500)
    expect(title?.replaces.at(-1)).toBe("last")
  })

  it("names the ids of the tasks too when an event is deleted", () => {
    const rows = [
      row({ id: "title" }),
      row({ id: "text", kind: "task", record: "t", fields: ["text"] }),
    ]
    const operations = queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({ rows, records: [event(), task("read", "t")] }),
    )
    expect(operations).toEqual([
      { do: "unqueue", ids: ["title", "text"] },
      {
        do: "queue",
        row: row({
          id: "new-1",
          action: "delete",
          fields: ["t"],
          replaces: ["title", "text"],
        }),
      },
    ])
  })

  it.each([
    ["the tasks that the screen showed on it", 2, ["t0", "t1"]],
    ["no task, when there was none", 0, []],
    ["the first 500 only", 501, Array.from({ length: 500 }, (_, n) => `t${n}`)],
  ])("names in the deletion of an event %s", (_, count, fields) => {
    const tasks = Array.from({ length: count }, (_, n) => task("read", `t${n}`))
    const operations = queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({ records: [event(), ...tasks] }),
    )
    expect(rowsOf(operations)).toEqual([
      row({ id: "new-1", action: "delete", fields }),
    ])
  })

  it("names nothing in the deletion of a task", () => {
    const operations = queueEdit(
      { do: "delete", kind: "task", record: "t" },
      withContext({ records: [event(), task("read", "t")] }),
    )
    expect(rowsOf(operations)).toMatchObject([{ record: "t", fields: [] }])
  })

  it("records no deletion while signed out with the data", () => {
    const operations = queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({
        memory: { ...MEMORY, status: "kept" },
        rows: [row({ id: "title" })],
      }),
    )
    expect(operations).toEqual([{ do: "unqueue", ids: ["title"] }])
  })

  it("says that a deletion saw no more than the screen showed", () => {
    const [deletion] = rowsOf(
      queueEdit(
        { do: "delete", kind: "personalEvent", record: EVENT },
        withContext({ rows: [row({ id: "repair", at: null, seen: 7 })] }),
      ),
    )
    expect(deletion).toMatchObject({ action: "delete", seen: 7 })
  })

  // `MEMORY` is at 41. The page of the first row has not come.
  it.each([
    [42, 7],
    [41, 41],
  ])("counts a change accepted at %i as seen at %i", (accepted, seen) => {
    const rows = [row({ id: "repair", at: null, seen: 7, accepted })]
    const [deletion] = rowsOf(
      queueEdit(
        { do: "delete", kind: "personalEvent", record: EVENT },
        withContext({ rows }),
      ),
    )
    expect(deletion).toMatchObject({ action: "delete", seen })
  })

  // The app completes an old mark, known by its id only. Nobody edited this now.
  it("adds a class to a mark in one row, as a repair", () => {
    const mark = { kind: "classMark", record: "hidden:class-1" }
    const typed = row({ ...mark, id: "typed", fields: ["hidden"] })
    const operations = queueEdit(
      {
        do: "change",
        ...mark,
        fields: { class: { uid: "class-1" } },
        isRepair: true,
      },
      withContext({
        rows: [typed],
        records: [{ ...mark, fields: { hidden: true } }],
      }),
    )
    const repair = { id: "new-1", fields: ["class"], at: null }
    expect(operations).toEqual([
      { do: "queue", row: row({ ...mark, ...repair }) },
    ])
  })

  it.each([null, { ...MEMORY, status: "deleted" } as const])(
    "records nothing without an account",
    (memory) => {
      expect(queueEdit(setTitle("a"), withContext({ memory }))).toEqual([])
    },
  )
})

describe("queueEdit, for what the device writes by itself", () => {
  const COPY = { title: "Judo", time: { startsAt: "a", endsAt: "b" } }
  const ref = { kind: "personalEvent", record: EVENT } as const
  const fill = { do: "create", ...ref, fields: COPY, isRepair: true } as const
  const follow = {
    do: "change",
    ...ref,
    fields: { title: "Judo" },
    isRepair: true,
  } as const

  it("creates an item without a time, so it only fills what is missing", () => {
    const [creation] = queueEdit(fill, withContext({ records: [] }))
    expect(creation).toEqual({
      do: "queue",
      row: row({
        id: "new-1",
        action: "create",
        fields: ["title", "time"],
        at: null,
      }),
    })
  })

  it("keeps apart what the student types in the item that it just made", () => {
    const [creation] = rowsOf(queueEdit(fill, withContext({ records: [] })))
    const typed = queueEdit(setTitle("a"), withContext({ rows: [creation!] }))
    expect(typed).toEqual([{ do: "queue", row: row({ id: "new-1" }) }])
  })

  // The account may have it already, and another device a title that was typed later.
  it("does not take the time of a creation that still waits", () => {
    const at = iso(NOW - 60_000)
    const fields = ["title", "time"]
    const creation = row({ id: "creation", action: "create", fields, at })
    const own = withContext({ rows: [creation] })
    expect(rowsOf(queueEdit(follow, own))).toMatchObject([{ at: null }])
  })

  it("changes an item that is here, and never creates it again", () => {
    expect(rowsOf(queueEdit(fill, withContext({})))).toEqual([
      row({ id: "new-1", fields: ["title"], at: null }),
      row({ id: "new-2", fields: ["time"], at: null }),
    ])
  })

  it("never takes the place of a deletion, which would bring the item back", () => {
    const deletion = row({ id: "deletion", action: "delete", fields: [] })
    const make = (gone: QueueRow, edit: Parameters<QueueEdit>[0] = fill) =>
      queueEdit(edit, withContext({ rows: [gone], records: [] }))
    expect(() => make(deletion)).toThrow("deleted")
    // Accepted, it is in the account for ever.
    expect(() => make({ ...deletion, accepted: 42 })).toThrow("deleted")
    // Refused, the account still has the item.
    const refused = [{ field: null, reason: "unknown_field" }] as const
    expect(rowsOf(make({ ...deletion, refused }))).toHaveLength(1)
    // What a student creates is not concerned: the apps give it a new id.
    const typed = { do: "create", ...ref, fields: COPY } as const
    expect(rowsOf(make(deletion, typed))).toHaveLength(1)
  })

  it("gives no time to a value that only follows the series", () => {
    expect(queueEdit(follow, withContext({}))).toEqual([
      { do: "queue", row: row({ id: "new-1", at: null }) },
    ])
  })

  it("has seen the version that this device wrote itself", () => {
    const rows = [row({ id: "old", accepted: 81 })]
    expect(rowsOf(queueEdit(follow, withContext({ rows })))).toEqual([
      row({ id: "new-1", at: null, seen: 81, replaces: ["old"] }),
    ])
  })

  it("gives the time of the edit that it replaces, and not the one of now", () => {
    const typed = iso(NOW - 1000)
    const rows = [row({ id: "typed", at: typed })]
    expect(rowsOf(queueEdit(follow, withContext({ rows })))).toEqual([
      row({ id: "new-1", at: typed, replaces: ["typed"] }),
    ])
  })

  it.each([
    ["repair", { action: "set", fields: ["title"] }, ["waiting"]],
    ["creation", { action: "create", fields: ["title", "time"] }, []],
  ] as const)(
    "has seen no more than a %s that still waits on the same field",
    (_, more, replaces) => {
      const rows = [row({ id: "waiting", at: null, seen: 7, ...more })]
      expect(rowsOf(queueEdit(follow, withContext({ rows })))).toEqual([
        row({ id: "new-1", at: null, seen: 7, replaces }),
      ])
    },
  )

  // `MEMORY` is at 41. An accepted creation names only what the account took from it.
  it.each([
    ["without the field, until its page comes", 42, ["time"], 7],
    ["without the field, and its page came", 41, ["time"], 41],
    ["with the field", 42, ["title", "time"], 42],
  ])(
    "looks at a creation that was accepted %s",
    (_, accepted, fields, seen) => {
      const creation = { action: "create", at: null, seen: 7 } as const
      const rows = [row({ id: "creation", ...creation, fields, accepted })]
      const [repair] = rowsOf(queueEdit(follow, withContext({ rows })))
      expect(repair).toMatchObject({ fields: ["title"], at: null, seen })
    },
  )

  // An older version of the app could not send it: the one of today does.
  it.each([null, iso(NOW - 1000)])(
    "leaves what waited for this version in its own row, typed at %s",
    (at) => {
      const held = { id: "held", fields: ["repeat"], at, seen: 7 } as const
      const rows = [row(held)]
      expect(queueEdit(follow, withContext({ rows }))).toEqual([
        { do: "queue", row: row({ id: "new-1", at: null }) },
      ])
      // About the same field, it has the time of that row, and saw no more than it.
      const rule = { ...follow, fields: { repeat: { every: "week" } } }
      expect(rowsOf(queueEdit(rule, withContext({ rows })))).toEqual([
        row({ ...held, id: "new-1", replaces: ["held"] }),
      ])
    },
  )

  it("says nothing of a field on which nothing waits", () => {
    const rows = [row({ id: "waiting", fields: ["color"], at: null, seen: 7 })]
    expect(rowsOf(queueEdit(follow, withContext({ rows })))).toEqual([
      row({ id: "new-1", at: null }),
    ])
  })
})

describe("queueEdit, for a calendar that is added again", () => {
  const RECORD = "c"
  const TYPED = iso(NOW - 1000)
  const waiting = (more: Partial<QueueRow>) =>
    row({ kind: "calendar", record: RECORD, at: TYPED, seen: 7, ...more })
  const add = (rows: readonly QueueRow[]) =>
    queueEdit(
      {
        do: "create",
        kind: "calendar",
        record: RECORD,
        fields: { visible: true },
      },
      withContext({
        rows,
        records: [
          {
            kind: "calendar",
            record: RECORD,
            fields: { name: "Mine", visible: false },
            calendar: null,
          },
        ],
      }),
    )
  const again = waiting({
    id: "new-1",
    action: "create",
    fields: ["visible"],
    at: iso(NOW),
    seen: 41,
  })
  const notFound = [{ field: null, reason: "calendar_not_found" }] as const

  it("leaves the edits of the other fields in their rows, with their time", () => {
    const rows = [
      waiting({ id: "name", fields: ["name"] }),
      waiting({ id: "hidden", fields: ["visible"] }),
    ]
    expect(add(rows)).toEqual([
      { do: "unqueue", ids: ["hidden"] },
      { do: "queue", row: { ...again, replaces: ["hidden"] } },
    ])
  })

  it("leaves what was refused for its own value, until the student edits it", () => {
    const refused = [{ field: "color", reason: "invalid" }] as const
    const rows = [waiting({ id: "color", fields: ["color"], refused })]
    expect(add(rows)).toEqual([{ do: "queue", row: again }])
  })

  it("sends a refused creation again, whole and with its time", () => {
    const rows = [
      waiting({
        id: "creation",
        action: "create",
        fields: ["name", "visible"],
        refused: notFound,
      }),
      waiting({ id: "color", fields: ["color"], refused: notFound }),
    ]
    expect(rowsOf(add(rows))).toEqual([
      waiting({
        id: "new-1",
        action: "create",
        fields: ["name", "visible"],
        replaces: expect.any(Array) as string[],
      }),
      waiting({
        id: "new-2",
        fields: ["color"],
        replaces: expect.any(Array) as string[],
      }),
      waiting({ id: "new-3", fields: ["visible"], at: iso(NOW) }),
    ])
  })

  it("gives a creation that waits a new id, because the link is another one", () => {
    const rows = [
      waiting({
        id: "creation",
        action: "create",
        fields: ["name", "visible"],
      }),
    ]
    const operations = add(rows)
    expect(operations[0]).toEqual({ do: "unqueue", ids: ["creation"] })
    expect(rowsOf(operations)[0]).toMatchObject({
      id: "new-1",
      action: "create",
      at: TYPED,
    })
  })
})

describe("queueEdit, for a task that moved from an event to another one", () => {
  const OTHER = "30000000-0000-4000-8000-000000000003"
  const MOVED = iso(NOW - 2000)
  const ofTask = (more: Partial<QueueRow>) =>
    row({ kind: "task", record: "t", fields: ["owner"], at: MOVED, ...more })
  const deletion = (more: Partial<QueueRow>) =>
    row({ action: "delete", fields: [], ...more })
  const deleteEvent = (rows: readonly QueueRow[]) =>
    queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({ rows, records: [event(), task("Shoes", "t")] }),
    )
  const moveAgain = (rows: readonly QueueRow[]) =>
    queueEdit(
      {
        do: "change",
        kind: "task",
        record: "t",
        fields: { owner: { personalEvent: OTHER } },
      },
      withContext({ rows, records: [task("Shoes", "t")] }),
    )

  // For the account, the task is still on the event that it left.
  it("deletes it by itself with the event, when the account did not hear of the move", () => {
    const rows = [
      row({ id: "title" }),
      ofTask({ id: "text", fields: ["text"], at: null, seen: 7 }),
      ofTask({ id: "move" }),
    ]
    expect(deleteEvent(rows)).toEqual([
      { do: "unqueue", ids: ["title", "text", "move"] },
      {
        do: "queue",
        row: deletion({
          id: "new-1",
          fields: ["t"],
          seen: 7,
          replaces: ["title", "text", "move"],
        }),
      },
      {
        do: "queue",
        row: deletion({
          id: "new-2",
          fields: ["owner"],
          at: MOVED,
          kind: "task",
          record: "t",
          seen: 7,
          replaces: ["text", "move"],
        }),
      },
    ])
  })

  it("says what was seen of that task, and nothing of the event", () => {
    const rows = [
      row({ id: "repair", at: null, seen: 7 }),
      ofTask({ id: "move" }),
    ]
    expect(rowsOf(deleteEvent(rows))).toEqual([
      deletion({
        id: "new-1",
        fields: ["t"],
        seen: 7,
        replaces: ["repair", "move"],
      }),
      deletion({
        id: "new-2",
        fields: ["owner"],
        at: MOVED,
        kind: "task",
        record: "t",
        seen: 41,
        replaces: ["move"],
      }),
    ])
  })

  // A repair has no time: it only fills, and any other owner in the account is later.
  it.each([MOVED, null])("gives it the time of that move: %s", (at) => {
    const rows = [
      ofTask({ id: "text", fields: ["text"], at: iso(NOW - 1000) }),
      ofTask({ id: "move", at }),
    ]
    expect(rowsOf(deleteEvent(rows))).toMatchObject([
      { kind: "personalEvent", fields: ["t"], at: iso(NOW) },
      { kind: "task", fields: ["owner"], at },
    ])
  })

  // That deletion names `owner` for its time only: it holds no value to keep.
  it("is replaced whole when the task is created again without an event", () => {
    const rows = [
      ofTask({ id: "gone", action: "delete" }),
      ofTask({ id: "owner" }),
    ]
    const create = {
      do: "create",
      kind: "task",
      record: "t",
      fields: { text: "Shoes" },
    } as const
    expect(
      rowsOf(queueEdit(create, withContext({ rows, records: [] }))),
    ).toMatchObject([{ replaces: ["gone"] }])
  })

  it("does not say so of a task that the student deletes itself", () => {
    const operations = queueEdit(
      { do: "delete", kind: "task", record: "t" },
      withContext({
        rows: [ofTask({ id: "move" })],
        records: [event(), task("Shoes", "t")],
      }),
    )
    expect(rowsOf(operations)).toEqual([
      deletion({
        id: "new-1",
        kind: "task",
        record: "t",
        replaces: ["move"],
      }),
    ])
  })

  it("deletes it too when the account refused the move", () => {
    const refused = [{ field: "owner", reason: "invalid" as const }]
    expect(rowsOf(deleteEvent([ofTask({ id: "move", refused })]))).toHaveLength(
      2,
    )
  })

  // The creation may be in the account, on the first event: only its answer is lost.
  it("deletes it too when its creation waits before the move", () => {
    const rows = [
      ofTask({ id: "new", action: "create", fields: ["owner", "text"] }),
      ofTask({ id: "move" }),
    ]
    expect(deleteEvent(rows)).toEqual([
      { do: "unqueue", ids: ["new", "move"] },
      {
        do: "queue",
        row: deletion({
          id: "new-1",
          fields: ["t"],
          replaces: ["new", "move"],
        }),
      },
      {
        do: "queue",
        row: deletion({
          id: "new-2",
          fields: ["owner"],
          at: MOVED,
          kind: "task",
          record: "t",
          replaces: ["new", "move"],
        }),
      },
    ])
  })

  it.each([
    ["did not move", [ofTask({ id: "text", fields: ["text"] })]],
    ["moved, as the account knows", [ofTask({ id: "move", accepted: 42 })]],
    [
      "was created on this event",
      [ofTask({ id: "new", action: "create", fields: ["owner", "text"] })],
    ],
  ])("sends the deletion of the event alone when the task %s", (_, rows) => {
    expect(rowsOf(deleteEvent(rows))).toMatchObject([
      { action: "delete", kind: "personalEvent" },
    ])
  })

  // The request sends it before the deletion of an event that the task left.
  it("waits with its latest move only", () => {
    const refused = [{ field: "owner", reason: "invalid" as const }]
    const rows = [ofTask({ id: "refused", refused }), ofTask({ id: "move" })]
    expect(moveAgain(rows)).toEqual([
      { do: "unqueue", ids: ["refused", "move"] },
      {
        do: "queue",
        row: ofTask({
          id: "new-1",
          at: iso(NOW),
          replaces: ["refused", "move"],
        }),
      },
    ])
  })
})

describe("the ids that an edit replaces", () => {
  const idsOf = (name: string, count: number) =>
    Array.from({ length: count }, (_, n) => `${name}-${n}`)
  const held = (name: string, count: number, field: string) => {
    const ids = idsOf(name, count)
    const id = ids.at(-1) ?? ""
    return row({ id, replaces: ids.slice(0, -1), fields: [field] })
  }
  const replacedBy = (
    edit: Parameters<QueueEdit>[0],
    rows: readonly QueueRow[],
  ) => rowsOf(queueEdit(edit, withContext({ rows }))).at(-1)?.replaces ?? []

  it("are all there, up to 500", () => {
    const rows = [held("title", 500, "title")]
    expect(replacedBy(setTitle("New"), rows)).toEqual(idsOf("title", 500))
  })

  it("keep both ends of a longer list, in their order", () => {
    let rows = [held("title", 1, "title")]
    for (let n = 1; n <= 800; n += 1)
      rows = rowsOf(
        queueEdit(
          setTitle(`Title ${n}`),
          withContext({ rows, newId: () => `title-${n}` }),
        ),
      ) as QueueRow[]
    const ids = idsOf("title", 800)
    expect(rows[0]?.replaces).toEqual([
      ...ids.slice(0, 250),
      ...ids.slice(-250),
    ])
  })

  it("keep the first and the last of each row that a deletion replaces", () => {
    const rows = [
      held("title", 500, "title"),
      held("color", 500, "color"),
      held("time", 3, "time"),
    ]
    const deletion = {
      do: "delete",
      kind: "personalEvent",
      record: EVENT,
    } as const
    const replaced = replacedBy(deletion, rows)
    expect(replaced).toHaveLength(500)
    expect(replaced).toEqual(
      expect.arrayContaining([
        "title-0",
        "title-499",
        "color-0",
        "color-499",
        ...idsOf("time", 3),
      ]),
    )
  })
})
