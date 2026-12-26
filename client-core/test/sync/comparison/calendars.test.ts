import { describe, expect, it } from "vitest"
import {
  CALENDAR,
  ENGLISH,
  id,
  INFO,
  INFO_AGAIN,
  INFO_OTHER_SCHOOL,
  INFO_OTHER_SETTINGS,
  OTHER_CALENDAR,
  storedCalendar,
} from "../examples/data"
import type { ServerState, StoredRecord } from "../examples"
import type { LocalRecord, QueueRow } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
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

const THIRD_CALENDAR = id("5", 3)
const calendar = (record: string) => ({ kind: "calendar", record })
const [first, second, third] = [CALENDAR, OTHER_CALENDAR, THIRD_CALENDAR].map(
  calendar,
) as [LocalRecord, LocalRecord, LocalRecord]

/** After the time of the edits of `row`. */
const LATER = "2026-09-29T10:00:00.000Z"
const SOONER = "2026-09-29T09:00:00.000Z"
const FIELDS = { name: "L3 Info", visible: true }
const here = (
  record: string,
  fields: LocalRecord["fields"] = FIELDS,
  onServer: LocalRecord["calendar"] = INFO,
) => item("calendar", record, fields, { calendar: onServer ?? null })

/** The account keeps for ever that `record` was merged. */
const merged = (record: string, mergedInto: string): StoredRecord => ({
  kind: "calendar",
  record,
  version: 41,
  deleted: true,
  mergedInto,
})
const removed = (record: string): StoredRecord => ({
  kind: "calendar",
  record,
  version: 42,
  deleted: true,
})
const inAccount = (
  record: string,
  fields: LocalRecord["fields"] = FIELDS,
  onServer: string | null = INFO.id,
) => storedCalendar(record, 40, fields, onServer)

const names = (records: readonly { kind: string; record: string }[]) =>
  records
    .filter(({ kind }) => kind === "calendar")
    .map(({ record }) => record)
    .toSorted()

describe("a calendar that the account merged", () => {
  const signedIn = { memory: memory() }

  it("moves to the one that stays, without a question", async () => {
    const { result, after } = await compareWith(
      { ...signedIn, records: [here(CALENDAR)] },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(result.sheet).toBeNull()
    expect(result.add[0]).toEqual({
      do: "moveCalendar",
      from: CALENDAR,
      to: OTHER_CALENDAR,
    })
    expect(names(after.records)).toEqual([OTHER_CALENDAR])
    expect(after.queue).toEqual([])
  })

  it("follows a chain to its end", async () => {
    const { result, after } = await compareWith(
      { ...signedIn, records: [here(CALENDAR)] },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        merged(OTHER_CALENDAR, THIRD_CALENDAR),
        inAccount(THIRD_CALENDAR),
      ]),
    )
    expect(result.add[0]).toMatchObject({ to: THIRD_CALENDAR })
    expect(names(after.records)).toEqual([THIRD_CALENDAR])
  })

  it("stops on a chain that turns round", async () => {
    const { after } = await compareWith(
      { ...signedIn, records: [here(CALENDAR)] },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        merged(OTHER_CALENDAR, CALENDAR),
      ]),
    )
    expect(names(after.records)).toEqual([])
  })

  it("is one line when the device holds both", async () => {
    const { after, sent } = await compareWith(
      { ...signedIn, records: [here(CALENDAR), here(OTHER_CALENDAR)] },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(names(after.records)).toEqual([OTHER_CALENDAR])
    expect(sent.count).toBe(1)
  })

  it("does not come back when the one that stayed was removed", async () => {
    const { result, after, sent } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR)],
        queue: [
          row(first, "creation", ["name", "visible"], { action: "create" }),
        ],
      },
      account(50, [merged(CALENDAR, OTHER_CALENDAR), removed(OTHER_CALENDAR)]),
    )
    expect(result.sheet).toBeNull()
    expect(result.add.map((operation) => operation.do)).toEqual([
      "remove",
      "unqueue",
    ])
    expect(after.records).toEqual([])
    expect(after.queue).toEqual([])
    expect(sent.count).toBe(0)
  })

  it("does not take the place of the same calendar asked for again", async () => {
    // Merged, removed, then added again on another device under a third id.
    const { after, sent } = await compareWith(
      { ...signedIn, records: [here(CALENDAR)] },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        removed(OTHER_CALENDAR),
        inAccount(THIRD_CALENDAR, { ...FIELDS, name: "Info, groupe 2" }),
      ]),
    )
    expect(after.records).toEqual([
      here(THIRD_CALENDAR, { ...FIELDS, name: "Info, groupe 2" }),
    ])
    expect(sent.count).toBe(1)
  })

  it("lets this device ask for it again under a new id", async () => {
    const creation = row(third, "again", ["name", "visible"], {
      action: "create",
    })
    const { after, sent } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR), here(THIRD_CALENDAR)],
        queue: [creation],
      },
      account(50, [merged(CALENDAR, OTHER_CALENDAR), removed(OTHER_CALENDAR)]),
    )
    expect(names(after.records)).toEqual([THIRD_CALENDAR])
    expect(after.queue).toEqual([creation])
    expect(sent.results[0]?.status).toBe("ok")
  })

  it("takes along the edit that waits, after its finished creation", async () => {
    const { result, after, sent } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR, { ...FIELDS, name: "Mon groupe" })],
        queue: [
          row(first, "creation", ["visible"], {
            action: "create",
            accepted: 41,
          }),
          row(first, "rename", ["name"], { replaces: ["former"], seen: 39 }),
        ],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(after.queue).toEqual([
      // The id that every copy of this phone computes.
      row(second, getDerivedId("moved", "rename", OTHER_CALENDAR), ["name"], {
        replaces: ["creation", "former"],
        seen: 39,
      }),
    ])
    expect(find(sent.records, second)?.fields?.["name"]).toBe("Mon groupe")
    expect(result.differences).toEqual([])
  })

  it("keeps the account's name over one that was refused, and says it", async () => {
    const { result, after } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR, { ...FIELDS, name: "Trop long" })],
        queue: [
          row(first, "rename", ["name"], {
            refused: [{ field: "name", reason: "too_long" }],
          }),
        ],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(after.queue).toEqual([])
    expect(result.differences).toEqual([
      {
        ...second,
        name: "L3 Info",
        field: "name",
        onDevice: "Trop long",
        inAccount: "L3 Info",
      },
    ])
  })

  it("moves a refused field that the account does not have", async () => {
    const refused = [{ field: "color", reason: "invalid" }] as const
    const { after } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR, { ...FIELDS, color: "red" })],
        queue: [row(first, "paint", ["color"], { refused })],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(after.queue).toEqual([
      row(second, getDerivedId("moved", "paint", OTHER_CALENDAR), ["color"], {
        refused,
      }),
    ])
    expect(find(after.records, second)?.fields?.["color"]).toBe("red")
  })

  it("prefers the edit that waits on the calendar that stays", async () => {
    const { result, after } = await compareWith(
      {
        ...signedIn,
        records: [
          here(CALENDAR, { ...FIELDS, name: "Ancien" }),
          here(OTHER_CALENDAR, { ...FIELDS, name: "Nouveau" }),
        ],
        queue: [row(first, "a", ["name"]), row(second, "b", ["name"])],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(after.queue).toEqual([row(second, "b", ["name"])])
    expect(result.differences).toMatchObject([
      { onDevice: "Ancien", inAccount: "Nouveau" },
    ])
  })

  /** Both were renamed here: the one that stays first, unless said otherwise. */
  const renameBoth = (
    inPlace: Partial<QueueRow> = {},
    moved: Partial<QueueRow> = {},
  ) =>
    compareWith(
      {
        ...signedIn,
        records: [
          here(CALENDAR, { ...FIELDS, name: "Dernier" }),
          here(OTHER_CALENDAR, { ...FIELDS, name: "Premier" }),
        ],
        queue: [
          row(first, "creation", ["name", "visible"], {
            action: "create",
            accepted: 41,
          }),
          row(second, "before", ["name"], { replaces: ["sent"], ...inPlace }),
          row(first, "after", ["name"], {
            at: LATER,
            replaces: ["former"],
            ...moved,
          }),
        ],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
  const nameOf = (records: Parameters<typeof find>[0]) =>
    find(records, second)?.fields?.["name"]

  it("keeps the later of two edits, which has seen the earlier one", async () => {
    const { result, after, sent } = await renameBoth()
    expect(after.queue).toEqual([
      row(second, after.queue[0]?.id ?? "", ["name"], {
        at: LATER,
        replaces: ["creation", "sent", "before", "former"],
      }),
    ])
    expect(nameOf(after.records)).toBe("Dernier")
    expect(nameOf(sent.records)).toBe("Dernier")
    expect(result.differences).toEqual([])
  })

  it("keeps an edit over a repair, which stays for its other fields", async () => {
    const repair = { at: null, fields: ["name", "visible"], replaces: [] }
    const { after, sent } = await renameBoth(repair)
    expect(after.queue).toEqual([
      row(second, "before", ["visible"], { at: null }),
      row(second, after.queue[1]?.id ?? "", ["name"], {
        at: LATER,
        replaces: ["creation", "former"],
      }),
    ])
    expect(nameOf(sent.records)).toBe("Dernier")
  })

  it("keeps the earlier edit when the later one was refused", async () => {
    const refused = [{ field: "name", reason: "too_long" }] as const
    const { after } = await renameBoth({}, { refused })
    expect(after.queue).toEqual([
      row(second, "before", ["name"], { replaces: ["sent"] }),
    ])
    expect(nameOf(after.records)).toBe("Premier")
  })

  it("keeps the valid edit when the one that stays has a refused one", async () => {
    const refused = [{ field: "name", reason: "too_long" }] as const
    const { after } = await renameBoth({ at: LATER, refused }, { at: SOONER })
    expect(nameOf(after.records)).toBe("Dernier")
    expect(after.queue).toMatchObject([{ record: OTHER_CALENDAR, refused: [] }])
  })

  it("stays when only one of the two was deleted here", async () => {
    const deletion = { action: "delete" } as const
    const { after, sent } = await compareWith(
      {
        ...signedIn,
        records: [here(CALENDAR)],
        queue: [row(second, "deletion", [], deletion)],
      },
      account(50, [
        merged(CALENDAR, OTHER_CALENDAR),
        inAccount(OTHER_CALENDAR),
      ]),
    )
    expect(names(after.records)).toEqual([OTHER_CALENDAR])
    expect(after.queue).toEqual([])
    expect(sent.count).toBe(1)
  })

  it("is found again after a restore that lost the merge", async () => {
    // The device followed the merge. The backup is from before it: both live.
    const { after, sent } = await compareWith(
      {
        records: [here(OTHER_CALENDAR)],
        memory: memory({ epoch: BEFORE, position: 70 }),
      },
      account(50, [inAccount(CALENDAR)], {
        account: {
          id: account(0, []).account.id,
          epoch: account(0, []).account.epoch,
          version: 50,
          restores: [{ epoch: BEFORE, position: 50 }],
        },
      }),
    )
    expect(names(after.records)).toEqual([CALENDAR, OTHER_CALENDAR])
    // The server says it again, and nothing is doubled.
    expect(sent.results).toMatchObject([{ status: "merged", into: CALENDAR }])
  })
})

describe("joining with calendars on both sides", () => {
  const CASES: {
    name: string
    device: LocalRecord
    records: StoredRecord[]
    matches?: { token: string; subscription: string }[]
    after: string[]
    isAsked: boolean
  }[] = [
    {
      name: "one calendar of the server is one line",
      device: here(CALENDAR),
      records: [inAccount(OTHER_CALENDAR)],
      after: [OTHER_CALENDAR],
      isAsked: false,
    },
    {
      name: "one school link imported twice is one line",
      device: here(CALENDAR, FIELDS, INFO_AGAIN),
      records: [inAccount(OTHER_CALENDAR)],
      matches: [{ token: INFO_AGAIN.token, subscription: OTHER_CALENDAR }],
      after: [OTHER_CALENDAR],
      isAsked: false,
    },
    {
      name: "one link read with the rules of two schools is two lines",
      device: here(CALENDAR, FIELDS, INFO_OTHER_SCHOOL),
      records: [inAccount(OTHER_CALENDAR)],
      after: [CALENDAR, OTHER_CALENDAR],
      isAsked: true,
    },
    {
      name: "one link read with and without a sign-in is two lines",
      device: here(CALENDAR, FIELDS, INFO_OTHER_SETTINGS),
      records: [inAccount(OTHER_CALENDAR)],
      after: [CALENDAR, OTHER_CALENDAR],
      isAsked: true,
    },
    {
      name: "a match with a calendar removed meanwhile is left out",
      device: here(CALENDAR),
      records: [removed(OTHER_CALENDAR)],
      matches: [{ token: INFO.token, subscription: OTHER_CALENDAR }],
      after: [CALENDAR],
      isAsked: true,
    },
    {
      name: "merged, removed, then asked for again: the present one",
      device: here(CALENDAR),
      records: [
        merged(CALENDAR, OTHER_CALENDAR),
        removed(OTHER_CALENDAR),
        inAccount(THIRD_CALENDAR),
      ],
      after: [THIRD_CALENDAR],
      isAsked: false,
    },
  ]

  it.each(CASES)("$name", async (scene) => {
    const state: ServerState = account(50, scene.records)
    const { result, after, sent } = await compareWith(
      { records: [scene.device] },
      state,
      {
        calendarMatches: scene.matches ?? [],
      },
    )
    expect(result.sheet !== null).toBe(scene.isAsked)
    expect(names(after.records)).toEqual(scene.after)
    expect(sent.count).toBe(scene.after.length)
  })

  it("keeps the account's name and says the other one", async () => {
    const { result, after } = await compareWith(
      {
        records: [
          here(CALENDAR, { ...FIELDS, name: "Mes cours", color: "#112233" }),
        ],
      },
      account(50, [inAccount(OTHER_CALENDAR)]),
    )
    expect(result.differences).toMatchObject([
      { record: OTHER_CALENDAR, onDevice: "Mes cours", inAccount: "L3 Info" },
    ])
    expect(find(after.records, second)?.fields).toEqual({
      ...FIELDS,
      color: "#112233",
    })
    expect(rowsOf(after)).toMatchObject([{ fields: ["color"], at: null }])
  })

  it("keeps here a calendar that the server no longer has", async () => {
    const { result, after, sent } = await compareWith(
      { records: [{ ...first, fields: FIELDS, calendar: null }] },
      account(50, [inAccount(OTHER_CALENDAR, FIELDS, ENGLISH.id)]),
    )
    expect(result.sheet?.onDevice.calendars).toEqual(["L3 Info"])
    expect(result.sheet?.added.calendars).toEqual([])
    expect(after.queue).toMatchObject([
      { refused: [{ field: null, reason: "calendar_not_found" }] },
    ])
    expect(names(after.records)).toEqual([CALENDAR, OTHER_CALENDAR])
    expect(sent.count).toBe(1)
  })
})

describe("a calendar that the server lost, added again here", () => {
  const linkWith = (queue: readonly QueueRow[]) =>
    compareWith(
      {
        memory: memory(),
        records: [here(CALENDAR, FIELDS, INFO_AGAIN)],
        queue,
      },
      account(50, [inAccount(CALENDAR, FIELDS, null)]),
    )

  it("keeps the calendar whose link waits", async () => {
    const { after } = await linkWith([
      row(first, "link", ["visible"], { action: "create" }),
    ])
    expect(find(after.records, first)?.calendar).toEqual(INFO_AGAIN)
    expect(rowsOf(after)).toMatchObject([
      { action: "create", fields: ["visible"] },
    ])
  })

  it("takes what the account says when no link waits, and sends none", async () => {
    const { after } = await linkWith([])
    expect(find(after.records, first)?.calendar).toBeNull()
    expect(rowsOf(after)).toEqual([])
  })
})
