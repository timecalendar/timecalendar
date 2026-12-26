import { describe, expect, it, vi } from "vitest"
import { compare as realCompare } from "../../../src/sync/comparison"
import type {
  AccountAnswer,
  AnyRecord,
  Edit,
  ErrorCode,
  Fields,
  JoinStep,
  LocalRecord,
  NetworkAnswer,
  OfferedText,
  QueueRow,
  SyncAnswer,
  SyncMemory,
  SyncOperation,
  SyncRequest,
  SyncStorage,
} from "../../../src/sync/contract"
import {
  ACCOUNT,
  createDevice,
  EPOCH_A,
  EPOCH_B,
  EVENT,
  event,
  iso,
  joined,
  live,
  MEMORY,
  NOW,
  ok,
  OFFLINE,
  OTHER_ACCOUNT,
  page,
  PERSON,
  restart,
  row,
  SERVER,
  setTitle,
  task,
  TASK,
} from "./device"
import { getUnsent } from "../../../src/sync/engine"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"

// Answers that come late, two tabs, and what an account does to a device when it
// is joined or left (the review of T50, points 2 and 3, and script 10).

const DAY = 24 * 60 * 60 * 1000
const IDENTITY = { person: PERSON, method: "email", address: null } as const
const OPEN: AccountAnswer = {
  person: PERSON,
  status: "open",
  account: { id: ACCOUNT, createdAt: "2026-09-01T08:00:00Z" },
}
const NONE: AccountAnswer = { person: PERSON, status: "none", account: null }
const readAccount =
  (...answers: readonly NetworkAnswer<AccountAnswer>[]) =>
  (): Promise<NetworkAnswer<AccountAnswer>> => {
    const [first = OFFLINE, ...others] = answers
    answers = others.length > 0 ? others : [first]
    return Promise.resolve(first)
  }

const askStep = async (step: Promise<JoinStep>) => {
  const answer = await step
  if (answer.step !== "ask") throw new Error(`No sheet: ${answer.step}`)
  return answer.sheet
}

const getDownload = async ({
  read,
}: Awaited<ReturnType<typeof createDevice>>) => {
  const { download } = await read()
  if (!download) throw new Error("Nothing is held")
  return download
}

/** What another tab writes when somebody else signs in there. */
const OTHER: SyncOperation[] = [
  { do: "erase", parts: ["records", "queue", "download"] },
  {
    do: "remember",
    memory: { ...MEMORY, account: OTHER_ACCOUNT, epoch: EPOCH_B, position: 7 },
  },
  { do: "put", ...event({ title: "Of the other account" }) },
]
const LATE = page({
  results: [{ id: "edit", status: "ok", version: 42 }],
  records: [live(event({ title: "Late" }), 42), live(task("late"), 43)],
  position: 43,
  count: 2,
})

describe("a late answer", () => {
  it("is not applied to the account that another tab joined meanwhile", async () => {
    const device = await createDevice(
      joined({}, [event()], [row({ id: "edit" })]),
    )
    device.answer(async () => {
      await device.write(...OTHER)
      return ok(LATE)
    })
    await device.client.syncNow()
    const { records, memory, queue } = await device.read()
    expect(records).toEqual([event({ title: "Of the other account" })])
    expect(memory).toMatchObject({ account: OTHER_ACCOUNT, position: 7 })
    expect(queue).toEqual([])
  })

  it("is not applied either when the account changes after the decision", async () => {
    const device = await createDevice(
      joined({}, [event()], [row({ id: "edit" })]),
    )
    device.answer(() => {
      device.beforeNextWrite(() => device.write(...OTHER))
      return ok(LATE)
    })
    await device.client.syncNow()
    const { records, memory } = await device.read()
    expect(records).toEqual([event({ title: "Of the other account" })])
    expect(memory).toMatchObject({ account: OTHER_ACCOUNT, position: 7 })
  })

  it.each([
    ["before the answer", false],
    ["after the decision", true],
  ])(
    "about a deleted account leaves the next one alone, joined %s",
    async (_, isAfter) => {
      const device = await createDevice(joined(), { whenDeleted: "removeData" })
      const join = async () => {
        await device.write(...OTHER)
        await device.save([setTitle("Not sent yet")])
      }
      device.answer(async () => {
        if (isAfter) device.beforeNextWrite(join)
        else await join()
        return { status: "error", code: "ACCOUNT_DELETED", retryAfter: null }
      })
      await device.client.syncNow()
      const { records, memory, queue } = await device.read()
      expect(records).toEqual([event({ title: "Not sent yet" })])
      expect(queue).toHaveLength(1)
      expect(memory).toMatchObject({ account: OTHER_ACCOUNT, status: "on" })
    },
  )

  it("about somebody else does not stop the account of that person", async () => {
    const device = await createDevice(joined())
    device.answer(async () => {
      await device.write(...OTHER)
      return { status: "error", code: "OTHER_ACCOUNT", retryAfter: null }
    })
    await device.client.syncNow()
    device.answer(page({ epoch: EPOCH_B, position: 7 }))
    const { state } = await device.client.syncNow()
    expect(state.status).toBe("upToDate")
    expect(device.requests.at(-1)?.account).toBe(OTHER_ACCOUNT)
  })

  it.each([
    ["kept", { status: "kept" }],
    ["ended", { stopped: { reason: "sessionEnded", since: iso(NOW) } }],
  ] as const)("changes nothing for a session that is %s", async (_, change) => {
    const device = await createDevice(joined())
    const memory = { ...MEMORY, ...change }
    device.answer(() => {
      device.beforeNextWrite(() => device.write({ do: "remember", memory }))
      return { status: "error", code: "UPDATE_REQUIRED", retryAfter: null }
    })
    await device.client.syncNow()
    expect((await device.read()).memory).toEqual(memory)
  })

  it.each(["accountDeleted", "sessionEnded"] as const)(
    "%s is about the account that this tab showed",
    async (tell) => {
      const device = await createDevice(joined(), { whenDeleted: "removeData" })
      await device.client.start()
      device.beforeNextWrite(() => device.write(...OTHER))
      await device.client[tell]()
      const { records, memory } = await device.read()
      expect(records).toEqual([event({ title: "Of the other account" })])
      expect(memory).toMatchObject({ status: "on", stopped: null })
    },
  )

  it.each([
    ["another position", { position: 60 }],
    ["another epoch", { epoch: EPOCH_B }],
    ["a session that ended", { status: "kept" as const }],
  ])("is lost for a device that is at %s", async (_, change) => {
    const device = await createDevice(
      joined({}, [event()], [row({ id: "edit" })]),
    )
    const memory = { ...MEMORY, ...change }
    device.answer(async () => {
      await device.write({ do: "remember", memory })
      return ok(LATE)
    })
    await device.client.syncNow()
    const after = await device.read()
    expect(after.records).toEqual([event()])
    expect(after.queue).toEqual([row({ id: "edit" })])
    expect(after.memory).toMatchObject({ ...change, lastSyncAt: null })
  })

  it("is not applied after a sign-out in this tab", async () => {
    const device = await createDevice(
      joined({}, [event()], [row({ id: "edit" })]),
    )
    device.answer(async () => {
      const { revision } = await device.read()
      await device.client.signOut("remove", revision)
      return ok(LATE)
    })
    await device.client.syncNow()
    const { records, memory, queue } = await device.read()
    expect({ records, memory, queue }).toEqual({
      records: [],
      memory: null,
      queue: [],
    })
  })

  it("does not put a page in the download of another epoch", async () => {
    const held = (epoch: string) =>
      ({
        do: "hold",
        download: {
          account: ACCOUNT,
          epoch,
          position: 0,
          restores: [],
          count: null,
        },
        records: [],
      }) as const
    const device = await createDevice([...joined(), held(EPOCH_A)])
    device.answer(async () => {
      await device.write({ do: "erase", parts: ["download"] }, held(EPOCH_B))
      return ok(page({ records: [live(task("of A"), 9)], position: 9 }))
    })
    await device.client.syncNow()
    const { download } = await device.read()
    expect(download).toMatchObject({ epoch: EPOCH_B, position: 0, count: null })
    expect(await device.storage.readDownload()).toEqual([])
  })
})

describe("a refusal that comes after the correction", () => {
  const tooLong = (id: string) =>
    page({
      results: [
        {
          id,
          status: "refused",
          refused: [{ field: "title", reason: "too_long" }],
        },
      ],
    })

  it("refuses the old edit only, and the corrected one goes with its own id", async () => {
    const device = await createDevice(joined())
    await device.save([setTitle("x".repeat(2000))])
    const [old] = (await device.read()).queue
    device.answer(
      async () => {
        await device.save([setTitle("Corrected")])
        return ok(tooLong(old?.id ?? ""))
      },
      ({ changes }) =>
        ok(
          page({
            results: changes.map(({ id }) => ({
              id,
              status: "ok",
              version: 42,
            })),
            records: [live(event({ title: "Corrected" }), 42)],
            position: 42,
          }),
        ),
    )
    const { state } = await device.client.syncNow()
    const [first, second] = device.requests.map(({ changes }) => changes[0])
    expect(second).toMatchObject({
      set: { title: "Corrected" },
      replaces: [first?.id],
    })
    expect(second?.id).not.toBe(first?.id)
    expect(state).toMatchObject({ status: "upToDate", refused: 0 })
    expect((await device.read()).queue).toEqual([])
  })

  it("stays, with the name of the item, until the student edits it", async () => {
    const device = await createDevice(joined())
    await device.save([setTitle("Too long")])
    const [old] = (await device.read()).queue
    device.answer(tooLong(old?.id ?? ""), page())
    const { state } = await device.client.syncNow()
    expect(state).toMatchObject({ status: "itemsRefused", refused: 1 })
    expect(await device.client.listRefused()).toEqual([
      {
        kind: "personalEvent",
        record: EVENT,
        name: "Too long",
        refused: [{ field: "title", reason: "too_long" }],
      },
    ])
  })
})

describe("a refused calendar that the account has later", () => {
  const CALENDAR = { kind: "calendar", record: "calendar" }
  const onServer = (token: string) => ({
    id: `on-server-${token}`,
    token,
    name: "L3 Info",
    schoolName: null,
    lastUpdatedAt: iso(NOW),
    createdAt: iso(NOW),
  })
  const typedAt = iso(NOW - 60_000)
  const missing = [{ field: null, reason: "calendar_not_found" }] as const
  const behind = [{ field: null, reason: "incomplete" }] as const
  const wrong = [{ field: "color", reason: "invalid" }] as const
  const tooLong = [{ field: "name", reason: "too_long" }] as const
  const rows = [
    row({
      ...CALENDAR,
      id: "creation",
      action: "create",
      fields: ["name", "visible"],
      at: null,
      refused: missing,
    }),
    row({
      ...CALENDAR,
      id: "name",
      fields: ["name"],
      at: typedAt,
      refused: behind,
    }),
    row({ ...CALENDAR, id: "color", fields: ["color"], refused: wrong }),
  ]
  const mine = { name: "Typed here", visible: true, color: "red" }
  const here = { ...CALENDAR, fields: mine, calendar: onServer("lost") }
  const there = {
    ...CALENDAR,
    fields: { name: "L3 Info", visible: true },
    calendar: onServer("again"),
  }
  const accept = ({ changes }: SyncRequest) =>
    ok(
      page({
        results: changes.map(({ id }) => ({ id, status: "ok", version: 43 })),
        records: [
          live({ ...there, fields: { name: "Typed here", visible: true } }, 43),
        ],
        position: 43,
      }),
    )
  // The numbers are not compared: the app has been open for a while.
  const heard = page({ records: [live(there, 42)], position: 42, count: null })

  it("sends once what was refused with it, with the time it was typed", async () => {
    const device = await createDevice(joined({}, [here], rows))
    device.answer(heard, accept)
    await device.client.syncNow()
    expect(device.requests).toHaveLength(2)
    expect(device.requests[1]?.changes).toMatchObject([
      { at: null, set: { visible: true } },
      { at: typedAt, set: { name: "Typed here" }, replaces: ["name"] },
    ])
    const { queue, records } = await device.read()
    expect(queue).toMatchObject([{ id: "color", refused: wrong }])
    expect(records).toMatchObject([
      { fields: mine, calendar: { token: "again" } },
    ])
  })

  it("sends the name of the calendar added again, when an older one was accepted", async () => {
    const creation = row({
      ...CALENDAR,
      id: "creation",
      action: "create",
      fields: ["name"],
      at: iso(NOW - 120_000),
      refused: missing,
    })
    const name = row({ ...CALENDAR, id: "name", fields: ["name"], at: typedAt })
    const device = await createDevice(
      joined({}, [here], [{ ...name, accepted: 42 }, creation]),
    )
    device.answer(heard, accept)
    await device.client.syncNow()
    expect(device.requests[1]?.changes).toMatchObject([
      { at: creation.at, set: { name: "Typed here" }, replaces: ["creation"] },
    ])
    expect((await device.read()).records).toMatchObject([
      { fields: { name: "Typed here" }, calendar: { token: "again" } },
    ])
  })

  it("sends nothing older than a later name that the account took", async () => {
    const creation = row({
      ...CALENDAR,
      id: "creation",
      action: "create",
      fields: ["name", "visible"],
      at: iso(NOW - 120_000),
      refused: tooLong,
    })
    const name = row({ ...CALENDAR, id: "name", fields: ["name"], at: typedAt })
    const device = await createDevice(
      joined({}, [here], [creation, { ...name, accepted: 42 }]),
    )
    device.answer(heard, accept)
    await device.client.syncNow()
    expect(device.requests[1]?.changes).toEqual([
      expect.objectContaining({ at: creation.at, set: { visible: true } }),
    ])
    expect((await device.read()).queue).toEqual([])
  })

  it("sends the name with the time of the calendar added again, when an older one waited", async () => {
    const ref = { ...CALENDAR, fields: ["name"] }
    const queue = [
      row({ ...ref, id: "name", at: typedAt, refused: behind }),
      row({
        ...ref,
        id: "creation",
        action: "create",
        at: iso(NOW),
        refused: missing,
      }),
    ]
    const device = await createDevice(joined({}, [here], queue))
    device.answer(heard, accept)
    await device.client.syncNow()
    expect(device.requests[1]?.changes.at(-1)).toMatchObject({
      at: iso(NOW),
      set: { name: "Typed here" },
    })
  })

  it("sends them to the calendar that stays, when the account has another copy", async () => {
    const color = { ...CALENDAR, fields: ["color"], at: typedAt }
    const device = await createDevice(
      joined(
        {},
        [here],
        [
          ...rows.slice(0, 1),
          row({ ...color, id: "color", refused: behind }),
          row({ ...color, id: "name", fields: ["name"], refused: tooLong }),
        ],
      ),
    )
    const kept = { ...there, record: "kept" }
    device.answer(
      page({
        records: [
          { ...CALENDAR, version: 42, deleted: true, mergedInto: "kept" },
          live(kept, 41),
        ],
        position: 42,
        count: null,
      }),
      ({ changes }) =>
        ok(
          page({
            results: changes.map(({ id }) => ({
              id,
              status: "ok",
              version: 43,
            })),
            records: [
              live({ ...kept, fields: { ...kept.fields, color: "red" } }, 43),
            ],
            position: 43,
          }),
        ),
    )
    await device.client.syncNow()
    expect(device.requests).toHaveLength(2)
    expect(device.requests[1]?.changes).toMatchObject([
      { record: "kept", at: typedAt, set: { color: "red" } },
    ])
    expect((await device.read()).queue).toMatchObject([
      { record: "kept", fields: ["name"], refused: tooLong },
    ])
  })

  // The app was updated, so it reads the whole account before it sends anything.
  const afterUpdate = async (
    calendar: NonNullable<LocalRecord["calendar"]> | null,
    {
      at = null,
      isDead = false,
      queue = [
        row({
          ...CALENDAR,
          id: "creation",
          action: "create",
          fields: ["name"],
          at,
        }),
        row({ ...CALENDAR, id: "hide", fields: ["visible"], at: typedAt }),
      ],
    }: {
      at?: string | null
      isDead?: boolean
      queue?: readonly QueueRow[]
    } = {},
  ) => {
    const fields = { name: "Typed here", visible: false }
    const hidden = { ...CALENDAR, fields, calendar }
    const device = await createDevice(joined({ format: 0 }, [hidden], queue))
    device.answer(
      page({
        records: [live({ ...there, ...(isDead && { calendar: null }) }, 42)],
        position: 42,
        count: 1,
      }),
      (request) =>
        request.changes.length > 0
          ? accept(request)
          : ok(page({ position: 42 })),
    )
    await device.client.syncNow()
    return device
  }

  it("takes the link of the account when this phone never had one", async () => {
    const device = await afterUpdate(null)
    expect(device.requests[1]?.changes).toMatchObject([
      { at: null, set: { name: "Typed here" } },
      { at: typedAt, set: { visible: false } },
    ])
    for (const change of device.requests[1]?.changes ?? [])
      expect(change).not.toHaveProperty("link")
    expect((await device.read()).records).toMatchObject([
      { calendar: { token: "again" } },
    ])
  })

  it("sends the edits when neither side has a link: that creation is over", async () => {
    const typed = await afterUpdate(null, { isDead: true, at: typedAt })
    expect(typed.requests[1]?.changes).toMatchObject([
      { at: typedAt, set: { name: "Typed here" } },
      { at: typedAt, set: { visible: false } },
    ])
    for (const change of typed.requests[1]?.changes ?? [])
      expect(change).not.toHaveProperty("link")
    expect((await typed.read()).queue).toEqual([])
    // The same for a creation that nobody typed.
    const repair = await afterUpdate(null, { isDead: true })
    expect(repair.requests[1]?.changes).toMatchObject([
      { at: null, set: { name: "Typed here" } },
      { at: typedAt, set: { visible: false } },
    ])
  })

  it("takes the living calendar of the account in place of a link it cannot give", async () => {
    const device = await afterUpdate(null, { at: typedAt })
    expect(device.requests[1]?.changes).toMatchObject([
      { at: typedAt, set: { name: "Typed here" } },
      { at: typedAt, set: { visible: false } },
    ])
    expect((await device.read()).records).toMatchObject([
      { calendar: { token: "again" } },
    ])
  })

  // The other field changed after the repair, which was made again behind the name.
  const nameThenRepair = (refused: QueueRow["refused"]) => [
    row({ ...CALENDAR, id: "name", fields: ["name"], at: typedAt, refused }),
    row({
      ...CALENDAR,
      id: "repair",
      action: "create",
      fields: ["name", "visible"],
      at: null,
    }),
    row({ ...CALENDAR, id: "hide", fields: ["visible"], at: iso(NOW) }),
  ]

  it("sends a name once, that was typed before the repair", async () => {
    const device = await afterUpdate(null, { queue: nameThenRepair([]) })
    expect(device.requests[1]?.changes).toMatchObject([
      { id: "name", at: typedAt, set: { name: "Typed here" } },
      { id: "hide", set: { visible: false } },
    ])
  })

  it("does not send a refused name again with the values of a repair", async () => {
    const device = await afterUpdate(null, { queue: nameThenRepair(tooLong) })
    expect(device.requests[1]?.changes).toMatchObject([
      { id: "hide", set: { visible: false } },
    ])
    expect((await device.read()).queue).toMatchObject([
      { id: "name", refused: tooLong },
    ])
  })

  it("sends the link of this phone when it has one", async () => {
    const device = await afterUpdate(onServer("mine"))
    expect(device.requests[1]?.changes).toMatchObject([
      { link: "mine" },
      { at: typedAt, set: { visible: false } },
    ])
  })

  it("does not hold the student who signs out", async () => {
    const device = await createDevice(joined({}, [here], rows.slice(0, 2)))
    device.answer(heard, accept)
    expect(await device.client.prepareSignOut()).toMatchObject({
      waiting: [],
      refused: [],
      count: 0,
    })
  })

  it("stays refused when the account refuses the name for itself", async () => {
    const device = await createDevice(joined({}, [here], rows.slice(0, 2)))
    device.answer(
      heard,
      ({ changes }) =>
        ok(
          page({
            results: changes.map(({ id, set }) =>
              set && "name" in set
                ? { id, status: "refused", refused: tooLong }
                : { id, status: "ok", version: 43 },
            ),
            records: [live(there, 43)],
            position: 43,
          }),
        ),
      page({ records: [live(there, 44)], position: 44 }),
    )
    await device.client.syncNow()
    await device.client.syncNow()
    expect(device.requests.map(({ changes }) => changes.length)).toEqual([
      0, 2, 0,
    ])
    expect((await device.read()).queue).toMatchObject([{ refused: tooLong }])
  })
})

describe("signing out", () => {
  it("lists a note saved in the other tab after the list was shown", async () => {
    const device = await createDevice(joined())
    device.answer(page())
    const shown = await device.client.prepareSignOut()
    expect(shown.count).toBe(0)

    await device.save([setTitle("Note of the other tab")])
    const step = await device.client.signOut("remove", shown.revision)
    expect(step).toMatchObject({
      step: "ask",
      list: { count: 1, waiting: [{ kind: "personalEvent", record: EVENT }] },
    })
    expect((await device.read()).records[0]?.fields.title).toBe(
      "Note of the other tab",
    )

    const revision = step.step === "ask" ? step.list.revision : ""
    expect(await device.client.signOut("remove", revision)).toEqual({
      step: "done",
    })
    const { records, queue, memory } = await device.read()
    expect([records, queue, memory]).toEqual([[], [], null])
  })

  it("lists it too when it is saved at the moment of the erase", async () => {
    const device = await createDevice(joined())
    const { revision } = await device.read()
    device.beforeNextWrite(() => device.save([setTitle("Just now")]))
    const step = await device.client.signOut("remove", revision)
    expect(step).toMatchObject({ step: "ask", list: { count: 1 } })
    expect((await device.read()).records).toHaveLength(1)
  })

  it("asks nothing when the other tab only synced", async () => {
    const device = await createDevice(joined())
    const { revision } = await device.read()
    device.answer(page())
    await device.openTab().syncNow()
    expect(await device.client.signOut("remove", revision)).toEqual({
      step: "done",
    })
  })

  it("keeps the data and the edits, and sends them at the next sign-in", async () => {
    const device = await createDevice(joined(), {
      network: { readAccount: readAccount(ok(OPEN)) },
    })
    await device.client.signOut("keep")
    expect(device.client.getState().status).toBe("signedOut")
    await device.save([setTitle("Typed while signed out")])
    device.answer(
      page({ restores: [], records: [live(event(), 30)], position: 41 }),
    )
    const step = await device.client.beginJoin(IDENTITY)
    expect(step.step).toBe("done")
    await device.client.syncNow()
    expect(device.requests.at(-1)?.changes).toMatchObject([
      { set: { title: "Typed while signed out" } },
    ])
  })
})

describe("signing out with a text that a deletion threw away", () => {
  const RESTORED = getRestoredId({ kind: "personalEvent", record: EVENT })
  type Device = Awaited<ReturnType<typeof createDevice>>
  type List = Awaited<ReturnType<Device["client"]["prepareSignOut"]>>

  const offer = (more: Partial<OfferedText> = {}): OfferedText => ({
    ...event({ title: "Thrown away" }),
    tasks: [],
    deletedHere: false,
    offeredAt: iso(NOW),
    closed: false,
    restored: false,
    ...more,
  })
  const withOffer = (...stored: readonly SyncOperation[]) =>
    createDevice([
      { do: "put", ...event({ title: "Of before joining" }) },
      { do: "setAside", savedAt: iso(NOW) },
      { do: "erase", parts: ["records"] },
      ...joined({}, []),
      { do: "offer", offer: offer() },
      ...stored,
    ])
  /** The account deleted these items before what is sent now reached it. */
  const deletedThere =
    (...records: readonly string[]) =>
    ({ changes }: SyncRequest) =>
      ok(
        page({
          results: changes.map(({ id }) => ({
            id,
            status: "gone",
            version: 42,
          })),
          records: records.map((record) => ({
            kind: record === TASK ? "task" : "personalEvent",
            record,
            version: 42,
            deleted: true,
          })),
          position: 42,
          count: 0,
        }),
      )
  const OFFERED = {
    waiting: [],
    refused: [],
    offered: [{ kind: "personalEvent", record: EVENT }],
    count: 1,
  }
  /** It asks with this list, erases nothing, and then erases at once. */
  const expectQuestion = async (
    { client, read }: Device,
    list: List,
    expected: object = OFFERED,
  ) => {
    expect(list).toMatchObject(expected)
    expect(list.offered).toEqual(await client.listOffers())
    const before = await read()
    expect(await client.signOut("remove", "old")).toEqual({ step: "ask", list })
    expect(await read()).toEqual(before)
    expect(await client.signOut("remove", list.revision)).toEqual({
      step: "done",
    })
    expect((await read()).offers).toEqual([])
  }
  const expectNoQuestion = async ({ client }: Device) => {
    const { offered, count } = await client.prepareSignOut()
    expect([offered, count]).toEqual([[], 0])
    expect(await client.signOut("remove", "old")).toEqual({ step: "done" })
  }

  it("lists a new task whose event was deleted, found by the last sync", async () => {
    const device = await createDevice(joined())
    await device.save([{ do: "create", ...task("New") }])
    device.answer(deletedThere(EVENT))
    const list = await device.client.prepareSignOut()
    await expectQuestion(device, list)
    expect(list.offered).toMatchObject([
      { name: "Dentist", tasks: [{ record: TASK, fields: { text: "New" } }] },
    ])
  })

  it("lists both texts of an event that was deleted twice", async () => {
    const device = await withOffer({ do: "put", ...event({ title: "Again" }) })
    device.answer(
      page({
        records: [
          {
            kind: "personalEvent",
            record: EVENT,
            version: 42,
            deleted: true,
            discarded: { title: "Newer" },
          },
        ],
        position: 42,
        count: 0,
      }),
    )
    const list = await device.client.prepareSignOut()
    await expectQuestion(device, list, { waiting: [], refused: [], count: 2 })
    expect(new Set(list.offered.map(({ name }) => name))).toEqual(
      new Set(["Newer", "Thrown away"]),
    )
    expect(list.offered).toHaveLength(2)
  })

  it.each<[string, Edit, object]>([
    [
      "the title of an event",
      setTitle("Typed"),
      { kind: "personalEvent", record: EVENT, name: "Typed" },
    ],
    [
      "the text of a task",
      { do: "change", kind: "task", record: TASK, fields: { text: "Typed" } },
      { kind: "task", record: TASK, name: "Typed" },
    ],
  ])("lists %s, typed for a deleted item", async (_, edit, offered) => {
    const device = await createDevice(joined({}, [event(), task("Call")]))
    await device.save([edit])
    device.answer(
      deletedThere(...(edit.kind === "task" ? [TASK] : [EVENT, TASK])),
    )
    const list = await device.client.prepareSignOut()
    await expectQuestion(device, list, { ...OFFERED, offered: [offered] })
  })

  it("lists it after an ordinary sync, and each time it is asked", async () => {
    const device = await createDevice(joined())
    await device.save([setTitle("Typed")])
    device.answer(deletedThere(EVENT), page({ position: 42, count: 0 }))
    await device.client.syncNow()
    expect(device.client.getState()).toMatchObject({
      status: "upToDate",
    })
    const first = await device.client.prepareSignOut()
    expect(first).toMatchObject(OFFERED)
    await expectQuestion(device, await device.client.prepareSignOut())
  })

  it("lists one that the same sync closed, because its text is not shown", async () => {
    const device = await withOffer()
    const restored = event({ title: "Typed since elsewhere" }, RESTORED)
    device.answer(page({ records: [live(restored, 42)], position: 42 }))
    const list = await device.client.prepareSignOut()
    await expectQuestion(device, list, {
      ...OFFERED,
      offered: [{ record: EVENT, name: "Thrown away", closed: true }],
    })
  })

  it("lists one that the student closed", async () => {
    const device = await withOffer({
      do: "offer",
      offer: offer({ closed: true }),
    })
    await expectQuestion(device, await device.client.prepareSignOut())
  })

  it.each([
    ["signed in", false],
    ["signed out with `keep`", true],
  ])("asks before it puts the copy back, %s", async (_, isKept) => {
    const device = await withOffer()
    if (isKept) await device.client.signOut("keep")
    const before = await device.read()
    expect(before.offers).toHaveLength(1)
    const { revision } = before
    const step = await device.client.putBack("old")
    expect(step).toMatchObject({ step: "ask", list: { ...OFFERED, revision } })
    expect(await device.read()).toEqual(before)
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    const { records, offers } = await device.read()
    expect(records).toEqual([event({ title: "Of before joining" })])
    expect(offers).toEqual([])
  })

  it("asks again when another tab turned an edit into an offer", async () => {
    const device = await createDevice(joined())
    await device.save([setTitle("Typed")])
    const shown = await device.client.prepareSignOut()
    expect(shown).toMatchObject({ offered: [], count: 1 })
    device.answer(deletedThere(EVENT))
    await device.openTab().syncNow()
    expect(await device.client.signOut("remove", shown.revision)).toMatchObject(
      {
        step: "ask",
        list: OFFERED,
      },
    )
  })

  it.each<[string, () => NetworkAnswer<SyncAnswer>]>([
    [
      "the account was erased",
      () => ({
        status: "error",
        code: "ACCOUNT_NOT_STARTED",
        retryAfter: null,
      }),
    ],
    ["a restore is not read yet", () => ok(restart(EPOCH_B, []))],
  ])("lists it beside every item when %s", async (_, answer) => {
    const device = await withOffer({ do: "put", ...task("Call") })
    device.answer(answer)
    await expectQuestion(device, await device.client.prepareSignOut(), {
      ...OFFERED,
      waiting: [{ kind: "task", record: TASK }],
      count: 2,
    })
  })

  it("counts an item once when it waits and is offered", async () => {
    const device = await withOffer(
      { do: "put", ...event() },
      { do: "queue", row: row({}) },
    )
    expect(await device.client.prepareSignOut()).toMatchObject({
      ...OFFERED,
      waiting: [{ kind: "personalEvent", record: EVENT }],
      count: 1,
    })
  })

  it("asks nothing when nothing is left", async () => {
    const device = await createDevice(joined())
    device.answer(page())
    await expectNoQuestion(device)
  })

  it.each<[string, Edit["kind"], Fields]>([
    ["a colour", "personalEvent", { color: "#445566" }],
    ["an exam mark", "personalEvent", { exam: "exam" }],
    ["a task that is done", "task", { done: true }],
    ["the place of a task", "task", { position: "b0" }],
  ])("asks nothing for %s of a deleted item", async (_, kind, fields) => {
    const device = await createDevice(joined({}, [event(), task("Call")]))
    const record = kind === "task" ? TASK : EVENT
    await device.save([{ do: "change", kind, record, fields }])
    device.answer(deletedThere(EVENT, TASK))
    await expectNoQuestion(device)
    expect(device.requests[0]?.changes).toMatchObject([{ set: fields }])
  })

  it("counts and names a text that was brought back once, as the item that waits", async () => {
    const device = await withOffer()
    await device.client.restoreOffer(offer())
    expect((await device.read()).offers).toEqual([
      offer({ closed: true, restored: true }),
    ])
    const list = await device.client.prepareSignOut()
    expect(list).toMatchObject({
      waiting: [{ kind: "personalEvent", record: RESTORED }],
      refused: [],
      offered: [],
      count: 1,
    })
    expect(list.waiting).toHaveLength(1)
    expect(await device.client.listOffers()).toEqual([])
  })

  it("names the text again once another one won, and counts it once", async () => {
    const device = await withOffer()
    await device.client.restoreOffer(offer())
    device.answer(({ changes }) =>
      ok(
        page({
          results: changes.map(({ id }) => ({
            id,
            status: "ok",
            version: 42,
            older: ["title"],
          })),
          records: [live(event({ title: "Theirs" }, RESTORED), 42)],
          position: 42,
        }),
      ),
    )
    const list = await device.client.prepareSignOut()
    await expectQuestion(device, list, {
      ...OFFERED,
      offered: [{ name: "Thrown away", closed: false }],
    })
    expect(list.offered).toHaveLength(1)
  })

  it("asks nothing once the text is restored and in the account", async () => {
    const device = await withOffer()
    await device.client.restoreOffer(offer())
    device.answer(({ changes }) =>
      ok(
        page({
          results: changes.map(({ id }) => ({ id, status: "ok", version: 42 })),
          records: [live(event({ title: "Thrown away" }, RESTORED), 42)],
          position: 42,
        }),
      ),
    )
    await expectNoQuestion(device)
  })

  it("asks nothing for a text that expired", async () => {
    const device = await withOffer()
    device.setNow(NOW + 30 * DAY + 1)
    await device.client.start()
    device.answer(page({ count: 0 }))
    await expectNoQuestion(device)
  })

  it("does not count it among the changes that wait to be sent", async () => {
    const device = await withOffer(
      { do: "put", ...task("Call") },
      {
        do: "queue",
        row: row({ kind: "task", record: TASK, fields: ["text"] }),
      },
    )
    await device.client.syncNow()
    expect(device.client.getState()).toMatchObject({ waiting: 1 })
    expect(await device.client.prepareSignOut()).toMatchObject({ count: 2 })
  })
})

describe("leaving an account that a restore of the server erased", () => {
  const EVENT_REF = { kind: "personalEvent", record: EVENT }
  const TASK_REF = { kind: "task", record: TASK }
  const failsWith = (code: ErrorCode) => (): NetworkAnswer<SyncAnswer> => ({
    status: "error",
    code,
    retryAfter: null,
  })
  /** Everything was sent before the restore: the queue is empty. */
  const erased = async (
    ...[memory, records, rows]: Parameters<typeof joined>
  ) => {
    const device = await createDevice([
      { do: "put", ...event({ title: "Of before joining" }) },
      { do: "setAside", savedAt: iso(NOW) },
      ...joined(memory, records ?? [event(), task("Call")], rows),
    ])
    device.answer(failsWith("ACCOUNT_NOT_STARTED"))
    return device
  }
  type Device = Awaited<ReturnType<typeof erased>>

  it("lists every item, although none waits to be sent", async () => {
    const device = await erased()
    const list = await device.client.prepareSignOut()
    expect(device.client.getState().status).toBe("notStarted")
    expect(list).toMatchObject({
      waiting: [EVENT_REF, TASK_REF],
      refused: [],
      count: 2,
    })
  })

  it.each([
    ["signing out with `remove`", "remove"],
    ["putting the copy back", "putBack"],
  ] as const)("asks before %s", async (_, how) => {
    const device = await erased()
    const leave = (revision: string | number) =>
      how === "remove"
        ? device.client.signOut("remove", revision)
        : device.client.putBack(revision)
    const { revision: old } = await device.read()
    await device.client.syncNow()
    const before = await device.read()

    const step = await leave(old)
    expect(step).toEqual({
      step: "ask",
      list: {
        waiting: [EVENT_REF, TASK_REF],
        refused: [],
        offered: [],
        count: 2,
        revision: before.revision,
      },
    })
    expect(await device.read()).toEqual(before)

    expect(await leave(before.revision)).toEqual({ step: "done" })
    const after = await device.read()
    expect(after.records).toEqual(
      how === "remove" ? [] : [event({ title: "Of before joining" })],
    )
    expect([after.memory, after.setAside]).toEqual([null, null])
  })

  it("counts an item once, and no deletion that waits", async () => {
    const refused = [{ field: "title", reason: "too_long" }] as const
    const device = await erased({}, undefined, [
      row({ refused }),
      row({ id: "deletion", action: "delete", record: "gone", fields: [] }),
    ])
    expect(await device.client.prepareSignOut()).toMatchObject({
      waiting: [TASK_REF],
      refused: [EVENT_REF],
      count: 2,
    })
  })

  it.each<[string, (device: Device) => Promise<unknown>]>([
    ["it signed out and kept its data", ({ client }) => client.signOut("keep")],
    ["its session ended", ({ client }) => client.sessionEnded()],
    ["the network stopped", ({ client }) => client.syncNow()],
    [
      "its version became too old",
      ({ client, answer }) => {
        answer(failsWith("UPDATE_REQUIRED"))
        return client.syncNow()
      },
    ],
  ])("still knows it after %s", async (_, happen) => {
    const device = await erased()
    await device.client.syncNow()
    await happen(device)
    expect(await device.client.putBack("old")).toMatchObject({
      step: "ask",
      list: { count: 2 },
    })
  })

  it("lists the kept items of an account that was deleted elsewhere", async () => {
    const device = await erased()
    await device.client.accountDeleted()
    const before = await device.read()
    const { client } = device
    expect(await client.putBack("old")).toMatchObject({ list: { count: 2 } })
    await client.closeAccountDeleted()
    const step = await client.putBack("old")
    expect(step).toMatchObject({ step: "ask", list: { count: 2 } })
    expect((await device.read()).records).toEqual(before.records)

    const revision = step.step === "ask" ? step.list.revision : ""
    expect(await client.putBack(revision)).toEqual({ step: "done" })
    expect((await device.read()).records).toEqual([
      event({ title: "Of before joining" }),
    ])
  })

  it("lists and sends everything when another device started it again", async () => {
    const again = { id: OTHER_ACCOUNT, createdAt: "2026-10-01T08:00:00Z" }
    const device = await createDevice(joined({}, [event(), task("Call")]), {
      network: { readAccount: readAccount(ok({ ...OPEN, account: again })) },
    })
    // The server says this of the old id: nobody has it any more.
    device.answer(failsWith("ACCOUNT_NOT_STARTED"))
    expect(await device.client.prepareSignOut()).toMatchObject({
      waiting: [EVENT_REF, TASK_REF],
      count: 2,
    })

    const empty = page({ restores: [], position: 0, count: 0 })
    device.answer(empty, empty)
    await device.client.beginJoin(IDENTITY)
    expect((await device.client.answerJoin("add")).step).toBe("done")
    const sent: string[] = []
    device.answer(({ changes }) => {
      sent.push(...changes.map(({ record }) => record))
      return ok(
        page({
          results: changes.map(({ id }) => ({ id, status: "ok", version: 2 })),
          records: [live(event(), 1), live(task("Call"), 2)],
          position: 2,
        }),
      )
    })
    expect((await device.client.prepareSignOut()).count).toBe(0)
    expect(sent.toSorted()).toEqual([EVENT, TASK].toSorted())
  })

  it("lists nothing once the account is started again and has everything", async () => {
    const answers = readAccount(
      ok({ ...OPEN, status: "none", account: null }),
      ok({ ...OPEN, status: "none", account: null }),
    )
    const again = { id: OTHER_ACCOUNT, createdAt: "2026-10-01T08:00:00Z" }
    const device = await createDevice(joined(), {
      network: {
        readAccount: answers,
        startAccount: () => Promise.resolve(ok({ ...OPEN, account: again })),
      },
    })
    device.answer(failsWith("ACCOUNT_NOT_STARTED"))
    await device.client.syncNow()
    device.answer(page({ restores: [], position: 0, count: 0 }))
    await device.client.beginJoin(IDENTITY)
    expect((await device.client.answerJoin("add")).step).toBe("done")
    device.answer(({ changes }) =>
      ok(
        page({
          results: changes.map(({ id }) => ({ id, status: "ok", version: 1 })),
          records: [live(event(), 1)],
          position: 1,
        }),
      ),
    )
    const { count, revision } = await device.client.prepareSignOut()
    expect(count).toBe(0)
    expect(await device.client.signOut("remove", revision)).toEqual({
      step: "done",
    })
  })
})

it("counts a change that was accepted as not sent until its page came", () => {
  const unsent = getUnsent({
    memory: MEMORY,
    queue: [row({ accepted: MEMORY.position + 1 })],
    records: [event()],
    download: null,
    setAside: null,
  })
  expect(unsent).toMatchObject({
    waiting: [{ kind: "personalEvent", record: EVENT }],
    refused: [],
  })
})

describe("leaving before the comparison that follows a restore", () => {
  const RESTORES = [{ epoch: EPOCH_A, position: 40 }]
  const all = { count: 2 }
  /** The backup had the event and not the task. The queue is empty. */
  const restored = async () => {
    const device = await createDevice(
      [
        { do: "put", ...event({ title: "Of before joining" }) },
        { do: "setAside", savedAt: iso(NOW) },
        ...joined({}, [event(), task("Call")]),
      ],
      { network: { readAccount: readAccount(ok(OPEN)) } },
    )
    device.answer(restart(EPOCH_B, RESTORES))
    return device
  }
  const onlyEvent = {
    epoch: EPOCH_B,
    restores: RESTORES,
    records: [live(event(), 40)],
    position: 40,
  }
  const cut = { more: true, count: null } as const
  const firstPage = page({ ...onlyEvent, ...cut })

  it("lists every item when the network stops in the download", async () => {
    const device = await restored()
    device.answer(firstPage)
    const list = await device.client.prepareSignOut()
    expect(list).toMatchObject(all)
    const step = await device.client.signOut("remove", "old")
    expect(step).toMatchObject({ step: "ask", list: all })
    expect(await device.client.signOut("remove", list.revision)).toEqual({
      step: "done",
    })
  })

  it("gives an app the same items from the parts that it stores", async () => {
    const device = await restored()
    device.answer(firstPage)
    await device.client.syncNow()
    const { waiting, refused } = await device.client.prepareSignOut()
    expect(waiting).toHaveLength(2)
    const { memory, queue, records, download, setAside } =
      await device.storage.read("all")
    expect(getUnsent({ memory, queue, records, download, setAside })).toEqual({
      waiting,
      refused,
    })
  })

  it("lists a deletion that waits: its item is still in the account", async () => {
    const device = await restored()
    device.answer(firstPage)
    await device.client.syncNow()
    await device.save([{ do: "delete", kind: "personalEvent", record: EVENT }])
    // The task of the event went with it.
    expect(await device.client.prepareSignOut()).toMatchObject({
      waiting: [{ kind: "personalEvent", record: EVENT }],
      count: 1,
    })
  })

  it("still knows it signed out, and after a sign-in that fails", async () => {
    const device = await restored()
    device.answer(firstPage)
    await device.client.syncNow()
    await device.client.signOut("keep")
    expect(await device.client.putBack("old")).toMatchObject({ list: all })

    device.answer(firstPage)
    expect(await device.client.beginJoin(IDENTITY)).toMatchObject({
      step: "failed",
      reason: "offline",
    })
    expect(await device.client.putBack("old")).toMatchObject({ list: all })
    // The pages that came are not kept.
    expect(await device.storage.readDownload()).toEqual([])
  })

  it("lists what the server lost once the comparison is done", async () => {
    const device = await restored()
    device.answer(page({ ...onlyEvent, count: 1 }))
    expect(await device.client.prepareSignOut()).toMatchObject({
      waiting: [{ kind: "task", record: TASK }],
      count: 1,
    })
  })

  it("resumes at the next sign-in, and has nothing to list", async () => {
    const device = await restored()
    await device.client.syncNow()
    await device.client.signOut("keep")
    const whole = page({
      epoch: EPOCH_B,
      restores: RESTORES,
      records: [live(event(), 39), live(task("Call"), 40)],
      position: 40,
      count: 2,
    })
    device.answer(whole)
    expect((await device.client.beginJoin(IDENTITY)).step).toBe("done")
    device.answer(page({ epoch: EPOCH_B, position: 40, count: 2 }))
    expect(await device.client.prepareSignOut()).toMatchObject({ count: 0 })
  })

  it("joins another account after it", async () => {
    const other = { id: OTHER_ACCOUNT, createdAt: "2026-10-01T08:00:00Z" }
    const device = await restored()
    await device.client.syncNow()
    await device.client.signOut("keep")
    const tab = await createDevice(
      [
        { do: "hold", download: await getDownload(device), records: [] },
        ...joined({ status: "kept" }),
      ],
      {
        network: { readAccount: readAccount(ok({ ...OPEN, account: other })) },
      },
    )
    tab.answer(page({ restores: [], records: [], position: 0, count: 0 }))
    expect((await tab.client.beginJoin(IDENTITY)).step).toBe("ask")
  })

  it("trusts the queue in a download that has another reason", async () => {
    const device = await createDevice(joined({ format: 0 }))
    device.answer(page({ ...onlyEvent, ...cut, epoch: EPOCH_A }))
    expect(await device.client.prepareSignOut()).toMatchObject({ count: 0 })
    expect((await device.read()).download).not.toBeNull()
  })
})

describe("putting the copy back", () => {
  const withCopy = () =>
    createDevice([
      { do: "put", ...event({ title: "Of before joining" }) },
      { do: "setAside", savedAt: iso(NOW) },
      ...joined(),
    ])

  it("is one write with `putBack` alone, and none after it", async () => {
    const device = await withCopy()
    const apply = vi.spyOn(device.storage, "apply")
    const { revision } = await device.read()
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    expect(apply.mock.calls).toEqual([[[{ do: "putBack" }], revision]])
  })

  it("writes nothing when it asks", async () => {
    const device = await withCopy()
    const { revision } = await device.read()
    await device.save([setTitle("Not sent")])
    const apply = vi.spyOn(device.storage, "apply")
    expect(await device.client.putBack(revision)).toMatchObject({
      step: "ask",
      list: { count: 1 },
    })
    expect(apply).not.toHaveBeenCalled()
  })
})

describe("joining an account", () => {
  const alone = () =>
    createDevice([{ do: "put", ...event() }], {
      network: { readAccount: readAccount(ok(OPEN)) },
    })
  const inAccount = page({
    restores: [],
    records: [live(task("of the account"), 3)],
    position: 3,
  })

  it("changes nothing until the answer, and nothing when it is cancelled", async () => {
    const device = await alone()
    const before = await device.read()
    device.answer(inAccount)
    await askStep(device.client.beginJoin(IDENTITY))
    const shown = await device.read()
    expect([shown.records, shown.queue, shown.memory]).toEqual([
      before.records,
      [],
      null,
    ])
    await device.client.cancelJoin()
    const after = await device.read()
    expect(after.records).toEqual(before.records)
    expect(after.download).toBeNull()
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "failed",
    })
  })

  it("leaves nothing behind when it is cancelled while a page is written", async () => {
    const device = await alone()
    device.answer(inAccount)
    const cancelled: Promise<void>[] = []
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5))
    device.beforeNextWrite(async () => {
      await pause()
      cancelled.push(device.client.cancelJoin())
      // The storage is slow: the cancel has time to read before this write.
      await pause()
    })
    const step = await device.client.beginJoin(IDENTITY)
    expect(step).toMatchObject({ step: "failed" })
    await Promise.all(cancelled)
    expect(cancelled).toHaveLength(1)
    expect((await device.read()).download).toBeNull()
  })

  it("asks again when an item was added under the sheet", async () => {
    const device = await alone()
    device.answer(inAccount)
    const first = await askStep(device.client.beginJoin(IDENTITY))
    expect(first.added.personalEvents).toBe(1)
    await device.save([
      { do: "create", ...event({}, "30000000-0000-4000-8000-000000000009") },
    ])
    device.answer(inAccount)
    const second = await askStep(device.client.answerJoin("add"))
    expect(second.added.personalEvents).toBe(2)
    device.answer(inAccount)
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "done",
    })
    expect((await device.read()).queue).toHaveLength(2)
  })

  it("keeps a refusal when the account changes and no sheet comes again", async () => {
    const emptied = {
      kind: "subject",
      record: "emptied",
      fields: { rawTitle: "Chimie" },
    }
    const device = await createDevice(
      [
        { do: "put", ...event() },
        { do: "put", ...emptied },
      ],
      { network: { readAccount: readAccount(ok(OPEN)) } },
    )
    device.answer(inAccount)
    await askStep(device.client.beginJoin(IDENTITY))
    // Another device brought the same event meanwhile.
    device.answer(
      page({ restores: [], records: [live(event(), 41)], count: 1 }),
    )
    const step = await device.client.answerJoin("doNotAdd")
    expect(step.step).toBe("done")
    const { records, queue, setAside } = await device.read()
    expect(records).toEqual([event()])
    expect(queue).toEqual([])
    expect(setAside).not.toBeNull()
  })

  it("says no difference after a refusal, because nothing was joined", async () => {
    const device = await createDevice(
      [
        { do: "put", ...event({ title: "On the device" }) },
        { do: "put", ...task("Only here") },
      ],
      {
        compare: realCompare,
        network: { readAccount: readAccount(ok(OPEN)) },
      },
    )
    const answer = page({ restores: [], records: [live(event(), 3)] })
    device.answer(answer)
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(answer)
    expect(await device.client.answerJoin("doNotAdd")).toMatchObject({
      step: "done",
      result: { differences: [] },
    })
    expect((await device.read()).records).toEqual([event()])
  })

  it("asks when another device started the account again after a restore", async () => {
    const stopped = { reason: "notStarted", since: iso(NOW) } as const
    const again = {
      ...OPEN,
      account: { id: OTHER_ACCOUNT, createdAt: "2026-10-01T08:00:00Z" },
    }
    const device = await createDevice(joined({ stopped }), {
      compare: realCompare,
      network: { readAccount: readAccount(ok(again)) },
    })
    const before = await device.read()
    device.answer(inAccount)
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet).toMatchObject({
      account: "full",
      isFromOtherAccount: false,
      inAccount: { tasks: 1 },
      added: { personalEvents: 1 },
    })
    const shown = await device.read()
    expect([shown.records, shown.queue, shown.memory]).toEqual([
      before.records,
      [],
      before.memory,
    ])
    expect(device.requests.flatMap(({ changes }) => changes)).toEqual([])

    device.answer(inAccount)
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "done",
    })
    const after = await device.read()
    expect(after.memory).toMatchObject({ account: OTHER_ACCOUNT })
    expect(after.records).toEqual(
      expect.arrayContaining([event(), task("of the account")]),
    )
  })

  it("sets the data aside, and puts it back", async () => {
    const device = await alone()
    device.answer(inAccount)
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(inAccount)
    await device.client.answerJoin("doNotAdd")
    const joinedNow = await device.read()
    expect(joinedNow.records.map(({ kind }) => kind)).toEqual(["task"])
    expect(joinedNow.setAside).not.toBeNull()

    await device.save([{ do: "create", ...event({}, "new") }])
    const step = await device.client.putBack(joinedNow.revision)
    expect(step).toMatchObject({ step: "ask", list: { count: 1 } })
    const revision = step.step === "ask" ? step.list.revision : ""
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    const after = await device.read()
    expect(after.records).toEqual([event()])
    expect([after.memory, after.queue, after.setAside]).toEqual([
      null,
      [],
      null,
    ])
  })

  describe("with a copy that is already set aside", () => {
    const NOTES = event({ title: "Notes from before" })
    const setAside = { savedAt: iso(NOW - DAY) }
    /** Joined A with [Do not add], lost A, and typed since. */
    const createLeft = async (memory: Partial<SyncMemory>) => {
      const device = await createDevice(
        [
          { do: "put", ...NOTES },
          { do: "setAside", ...setAside },
          { do: "erase", parts: ["records"] },
          ...joined({ account: OTHER_ACCOUNT, ...memory }, [event()]),
        ],
        {
          compare: realCompare,
          network: { readAccount: readAccount(ok(OPEN)) },
        },
      )
      await device.client.start()
      return device
    }
    type Left = Awaited<ReturnType<typeof createLeft>>
    const putBackAnyway = async ({ client, read }: Left) => {
      const step = await client.putBack((await read()).revision)
      if (step.step === "ask") await client.putBack(step.list.revision)
      return (await read()).records
    }

    it("shows its date before [Do not add], and keeps it after a cancel", async () => {
      const device = await createLeft({ status: "deleted" })
      device.answer(inAccount)
      const sheet = await askStep(device.client.beginJoin(IDENTITY))
      expect(sheet.replaces).toEqual(setAside)
      await device.client.cancelJoin()
      expect((await device.read()).setAside).toEqual(setAside)
      expect(await putBackAnyway(device)).toEqual([NOTES])
    })

    it("replaces it with [Do not add]", async () => {
      const device = await createLeft({ status: "deleted" })
      device.answer(inAccount)
      await askStep(device.client.beginJoin(IDENTITY))
      device.answer(inAccount)
      await device.client.answerJoin("doNotAdd")
      expect((await device.read()).setAside).toEqual({ savedAt: iso(NOW) })
      expect(await putBackAnyway(device)).toEqual([event()])
    })

    it("leaves it as it was with [Add]", async () => {
      const device = await createLeft({ status: "deleted" })
      device.answer(inAccount)
      await askStep(device.client.beginJoin(IDENTITY))
      device.answer(inAccount)
      expect(await device.client.answerJoin("add")).toMatchObject({
        step: "done",
      })
      expect((await device.read()).setAside).toEqual(setAside)
      expect(await putBackAnyway(device)).toEqual([NOTES])
    })

    // The mark of a date and its event, in two pages.
    it.each([
      ["first", true],
      ["last", false],
    ])("names a date after its event, which comes %s", async (_, isFirst) => {
      const mark = (hidden: boolean): LocalRecord => ({
        kind: "dateMark",
        record: "30000000-0000-4000-8000-000000000009",
        fields: { date: { event: EVENT, day: "2026-10-30" }, hidden },
      })
      const weekly = (color: string) =>
        event({
          title: "Basket",
          color,
          repeat: {
            from: "2026-10-02",
            shift: 0,
            every: 1,
            unit: "week",
            weekdays: null,
            until: null,
            zone: "Europe/Paris",
          },
        })
      const device = await createDevice(
        [
          { do: "put", ...NOTES },
          { do: "setAside", ...setAside },
          { do: "erase", parts: ["records"] },
          { do: "put", ...weekly("#445566") },
          { do: "put", ...mark(true) },
        ],
        {
          compare: realCompare,
          network: { readAccount: readAccount(ok(OPEN)) },
        },
      )
      const [one, two] = [weekly("#112233"), mark(false)]
      const pages = isFirst ? [one, two] : [two, one]
      const serve = () =>
        device.answer(
          ...pages.map((record, index) =>
            page({
              restores: [],
              records: [live(record, index + 1)],
              position: index + 1,
              ...(index === 0
                ? ({ more: true, count: null } as const)
                : { count: 2 }),
            }),
          ),
        )
      serve()
      const { notKept } = await askStep(device.client.beginJoin(IDENTITY))
      expect(notKept).toHaveLength(2)
      expect(notKept.map(({ name }) => name)).toEqual(["Basket", "Basket"])
      serve()
      expect(await device.client.answerJoin("add")).toMatchObject({
        step: "done",
        result: { differences: notKept },
      })
    })

    it("leaves it as it was when the account holds everything", async () => {
      const device = await createLeft({ status: "deleted" })
      device.answer(page({ records: [live(event(), 3)], position: 3 }))
      expect(await device.client.beginJoin(IDENTITY)).toMatchObject({
        step: "done",
      })
      expect((await device.read()).setAside).toEqual(setAside)
      expect(await putBackAnyway(device)).toEqual([NOTES])
    })

    /** The sheet names no copy, and something is saved here before the answer. */
    const refuseLate = async (saved: LocalRecord, ...inIt: AnyRecord[]) => {
      const device = await createDevice(
        [
          { do: "put", ...NOTES },
          { do: "setAside", ...setAside },
          { do: "erase", parts: ["records"] },
        ],
        {
          compare: realCompare,
          network: {
            readAccount: readAccount(ok(NONE), ok(OPEN)),
          },
        },
      )
      const sheet = await askStep(device.client.beginJoin(IDENTITY))
      expect(sheet).toMatchObject({ account: "notStarted", replaces: null })
      // Another device starts the account, and another tab saves this.
      await device.save([{ do: "create", ...saved }])
      const count = inIt.length
      const answer = { restores: [], records: inIt, position: 3, count }
      device.answer(page(answer))
      const step = await device.client.answerJoin("doNotAdd")
      return { device, step }
    }
    const subject = (customName: string | null) => ({
      kind: "subject",
      record: "chimie",
      fields: { rawTitle: "Chimie", title: customName },
    })

    it("stays when no sheet named it, and [Do not add] still adds nothing", async () => {
      const { device, step } = await refuseLate(subject(null))
      expect(step).toMatchObject({ step: "done", result: { differences: [] } })
      const { records, queue, setAside: copy } = await device.read()
      expect({ records, queue, copy }).toEqual({
        records: [],
        queue: [],
        copy: setAside,
      })
      expect(await putBackAnyway(device)).toEqual([NOTES])
    })

    it("asks again when no sheet named it and a value differs, and is then replaced", async () => {
      const { device, step } = await refuseLate(
        subject("mine"),
        live(subject("theirs"), 3),
      )
      const difference = { field: "title", onDevice: "mine" }
      expect(step).toMatchObject({
        step: "ask",
        sheet: { replaces: setAside, notKept: [difference] },
      })
      expect((await device.read()).setAside).toEqual(setAside)
      const records = [live(subject("theirs"), 3)]
      device.answer(page({ restores: [], records, position: 3, count: 1 }))
      expect(await device.client.answerJoin("doNotAdd")).toMatchObject({
        step: "done",
        result: { differences: [] },
      })
      const after = await device.read()
      expect(after.records).toEqual([subject("theirs")])
      expect(after.queue).toEqual([])
      expect(await putBackAnyway(device)).toEqual([subject("mine")])
    })

    it("asks again when a value that no copy will hold changes under the sheet", async () => {
      const device = await createDevice(
        [
          { do: "put", ...NOTES },
          { do: "setAside", ...setAside },
          { do: "erase", parts: ["records"] },
          { do: "put", ...subject("mine") },
        ],
        {
          compare: realCompare,
          network: { readAccount: readAccount(ok(OPEN)) },
        },
      )
      const theirs = {
        restores: [],
        records: [live(subject("theirs"), 3)],
        position: 3,
        count: 1,
      }
      device.answer(page(theirs))
      const first = await askStep(device.client.beginJoin(IDENTITY))
      expect(first.notKept).toMatchObject([{ onDevice: "mine" }])
      await device.save([{ do: "change", ...subject("mine 2") }])
      device.answer(page(theirs))
      const second = await askStep(device.client.answerJoin("add"))
      expect(second.notKept).toMatchObject([{ onDevice: "mine 2" }])
      device.answer(page(theirs))
      expect(await device.client.answerJoin("add")).toMatchObject({
        step: "done",
        result: { differences: [{ onDevice: "mine 2" }] },
      })
      expect(await putBackAnyway(device)).toEqual([NOTES])
    })

    it("is in the state after the account was deleted, and once that is closed", async () => {
      const { client } = await createLeft({})
      await client.accountDeleted()
      expect(client.getState()).toEqual({
        status: "accountDeleted",
        isDataKept: true,
        setAside,
      })
      await client.closeAccountDeleted()
      expect(client.getState()).toMatchObject({ status: "signedOut", setAside })
    })
  })

  it.each([
    ["another account", { account: OTHER_ACCOUNT }],
    ["the same account of another server", { server: "https://other.test" }],
  ])("leaves the queue of %s behind", async (_, of) => {
    const compare = vi.fn(realCompare)
    const memory = { ...of, person: "b".repeat(32), status: "kept" } as const
    const device = await createDevice(joined(memory, [event()], [row({})]), {
      compare,
      network: { readAccount: readAccount(ok(OPEN)) },
    })
    device.answer(inAccount)
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet.isFromOtherAccount).toBe(true)
    const seen = compare.mock.lastCall?.[0]
    expect(seen?.device).toMatchObject({ queue: [] })
    expect(seen?.device.memory?.account).not.toBe(ACCOUNT)

    device.answer(inAccount)
    await device.client.answerJoin("add")
    const after = await device.read()
    expect(after.queue).toMatchObject([{ action: "create", at: null }])
    expect(after.memory).toMatchObject({ account: ACCOUNT, server: SERVER })
  })

  it("says when there is no room for the copy, and changes nothing", async () => {
    const device = await alone()
    device.answer(inAccount)
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(inAccount)
    device.fill(true)
    const step = await device.client.answerJoin("doNotAdd")
    device.fill(false)
    expect(step).toEqual({ step: "failed", reason: "noSpace" })
    expect((await device.read()).records).toEqual([event()])
  })

  it("stops when somebody else is signed in now", async () => {
    const device = await createDevice([{ do: "put", ...event() }], {
      network: {
        readAccount: readAccount(ok({ ...OPEN, person: "b".repeat(32) })),
      },
    })
    expect(await device.client.beginJoin(IDENTITY)).toEqual({
      step: "failed",
      reason: "otherAccount",
    })
    expect((await device.read()).records).toEqual([event()])
  })

  it("starts an account only after the answer, for the person of the sheet", async () => {
    const started: unknown[] = []
    const none = { person: PERSON, status: "none", account: null } as const
    const device = await createDevice([{ do: "put", ...event() }], {
      network: {
        readAccount: readAccount(ok(none)),
        startAccount: (request) => {
          started.push(request)
          return Promise.resolve(ok(OPEN))
        },
      },
    })
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet.account).toBe("notStarted")
    expect(started).toEqual([])
    device.answer(page({ restores: [], position: 0, count: 0 }))
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "done",
    })
    expect(started).toEqual([{ person: PERSON }])
    expect((await device.read()).queue).toMatchObject([
      { action: "create", at: null },
    ])
  })

  // The account can be read during a pause, so joining goes on until here.
  const PAUSED = {
    status: "error",
    code: "SYNC_PAUSED",
    retryAfter: null,
  } as const
  const FIRST = page({
    restores: [],
    records: [live(task("of the account"), 1)],
    position: 1,
    more: true,
    count: null,
  })
  it.each<[string, NetworkAnswer<SyncAnswer>[]]>([
    ["the first page", [PAUSED]],
    ["the second page", [ok(FIRST), PAUSED]],
  ])("loses nothing when a pause begins before %s", async (_, answers) => {
    const device = await alone()
    const before = await device.read()
    device.answer(...answers.map((answer) => () => answer))
    expect(await device.client.beginJoin(IDENTITY)).toEqual({
      step: "failed",
      reason: "unavailable",
    })
    const { records, queue, memory, download } = await device.read()
    expect({ records, queue, memory, download }).toEqual({
      records: before.records,
      queue: before.queue,
      memory: null,
      download: null,
    })
    // The pause is over: the same call goes to the end.
    device.answer(inAccount)
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(inAccount)
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "done",
    })
    const after = await device.read()
    expect(after.records.map(({ kind }) => kind).toSorted()).toEqual([
      "personalEvent",
      "task",
    ])
    expect(after.queue).toMatchObject([{ action: "create", at: null }])
  })

  it("starts no account during a pause, and starts it after", async () => {
    const none = { person: PERSON, status: "none", account: null } as const
    const answers: NetworkAnswer<AccountAnswer>[] = [PAUSED, ok(OPEN)]
    const device = await createDevice([{ do: "put", ...event() }], {
      network: {
        readAccount: readAccount(ok(none)),
        startAccount: () => Promise.resolve(answers.shift() ?? OFFLINE),
      },
    })
    await askStep(device.client.beginJoin(IDENTITY))
    expect(await device.client.answerJoin("add")).toEqual({
      step: "failed",
      reason: "unavailable",
    })
    expect(await device.read()).toMatchObject({
      records: [event()],
      memory: null,
    })
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(page({ restores: [], position: 0, count: 0 }))
    expect(await device.client.answerJoin("add")).toMatchObject({
      step: "done",
    })
    expect((await device.read()).queue).toHaveLength(1)
  })

  it.each([
    [OFFLINE, "offline"],
    [{ status: "none", isOffline: false }, "unavailable"],
    [
      { status: "error", code: "NEW_ACCOUNTS_PAUSED", retryAfter: null },
      "newAccountsPaused",
    ],
  ] as const)("says why it failed: %j", async (answer, reason) => {
    const device = await createDevice([{ do: "put", ...event() }], {
      network: { readAccount: readAccount(answer) },
    })
    expect(await device.client.beginJoin(IDENTITY)).toEqual({
      step: "failed",
      reason,
    })
    expect(device.client.getState().status).toBe("signedOut")
  })
})

/** Like the database of a browser: in order, and each answer comes later. */
function makeSlow(storage: SyncStorage, steps: number): void {
  let last: Promise<unknown> = Promise.resolve()
  const slow =
    <A extends unknown[], T>(work: (...given: A) => Promise<T>) =>
    (...given: A): Promise<T> => {
      const answer = last.then(async () => {
        const result = await work(...given)
        for (let step = 0; step < steps; step += 1) await Promise.resolve()
        return result
      })
      last = answer.catch(() => null)
      return answer
    }
  const { read, readDownload, apply } = storage
  Object.assign(storage, {
    read: slow(read),
    readDownload: slow(readDownload),
    apply: slow(apply),
  })
}

// The website closes its database for the account on these.
// Offers follow the data of the device, not the account (D02, and loss 11).
describe("the texts still offered when the account ends or changes", () => {
  const SOMEBODY = "b".repeat(32)
  const TEXT = "Thrown away"
  // In the order of their ids: both are of the same hour.
  const [GONE, CLOSED] = ["gone", "old"] as const
  const HERE = event({ title: "Still here" }, "here")
  const RESTORED = getRestoredId({ kind: "personalEvent", record: GONE })
  const offer = (record: string, closed = false): OfferedText => ({
    ...event({ title: TEXT }, record),
    tasks: [],
    deletedHere: false,
    offeredAt: iso(NOW),
    closed,
    restored: false,
  })
  const OFFERS = [offer(GONE), offer(CLOSED, true)]
  const offers = OFFERS.map((one) => ({ do: "offer", offer: one }) as const)
  const inAccount = (...records: readonly LocalRecord[]) =>
    page({
      restores: [],
      records: records.map((one) => live(one, 3)),
      position: 3,
      count: records.length,
    })
  const NO_ACCOUNT = { person: PERSON, status: "none", account: null } as const
  const KEPT = { account: OTHER_ACCOUNT, status: "kept" } as const
  const WHO = {
    same: { ...KEPT, person: PERSON },
    another: { ...KEPT, person: SOMEBODY },
  }
  type Memory = Partial<SyncMemory> | null

  /** The phone holds two offers, and joins the account of `PERSON`. */
  const phoneOf = (memory: Memory, records: readonly LocalRecord[] = [HERE]) =>
    createDevice(
      [
        ...joined(memory ?? {}, records).filter(
          (one) => memory || one.do !== "remember",
        ),
        ...offers,
      ],
      { network: { readAccount: readAccount(ok(OPEN)) } },
    )
  type Device = Awaited<ReturnType<typeof phoneOf>>
  /** With an answer there is a sheet, and without one there is none. */
  const join = async (
    device: Device,
    choice: "add" | "doNotAdd" | null,
    account: SyncAnswer = inAccount(task("of the account")),
  ) => {
    device.answer(account)
    if (choice) {
      await askStep(device.client.beginJoin(IDENTITY))
      expect((await device.read()).offers).toEqual(OFFERS)
      device.answer(account)
    }
    const step = await (choice
      ? device.client.answerJoin(choice)
      : device.client.beginJoin(IDENTITY))
    expect(step.step).toBe("done")
    const { memory, offers: left } = await device.read()
    expect(memory).toMatchObject({ account: ACCOUNT, person: PERSON })
    return left
  }
  const sentText = ({ requests }: Device) =>
    requests
      .flatMap(({ changes }) => changes)
      .filter((one) => JSON.stringify(one).includes(TEXT))
  /** The server takes every change, and then holds `count` items. */
  const accept =
    (count: number) =>
    ({ changes }: SyncRequest) =>
      ok(
        page({
          results: changes.map(({ id }) => ({ id, status: "ok", version: 4 })),
          position: 4,
          count,
        }),
      )
  const deleteElsewhere = async (device: Device) => {
    device.answer(() => ({
      status: "error",
      code: "ACCOUNT_DELETED",
      retryAfter: null,
    }))
    await device.client.syncNow()
  }

  it.each<[string, (device: Device) => Promise<unknown>]>([
    ["from this phone", ({ client }) => client.accountDeleted()],
    ["from another device", deleteElsewhere],
  ])("keeps them when the account is deleted %s", async (_, end) => {
    const device = await phoneOf({}, [HERE])
    await device.save([{ do: "change", ...HERE, fields: { color: "#445566" } }])
    await end(device)
    const after = await device.read()
    expect(after.memory).toMatchObject({ status: "deleted" })
    expect(after.queue).toEqual([])
    expect(after.offers).toEqual(OFFERS)
    expect(await device.client.listOffers()).toMatchObject(OFFERS)
  })

  it("keeps them once the message is closed, and ends them after 30 days", async () => {
    const device = await phoneOf({})
    await device.client.accountDeleted()
    await device.client.closeAccountDeleted()
    device.setNow(NOW + 30 * DAY)
    await device.client.start()
    const kept = await device.read()
    expect(kept.memory).toBeNull()
    expect(kept.offers).toEqual(OFFERS)
    device.setNow(NOW + 30 * DAY + 1)
    await device.client.start()
    expect((await device.read()).offers).toEqual([])
  })

  it.each([
    ["the message is shown", false],
    ["the message is closed", true],
  ])("brings one back while %s, and sends it once", async (_, isClosed) => {
    const device = await phoneOf({})
    await device.client.accountDeleted()
    if (isClosed) await device.client.closeAccountDeleted()
    await device.client.restoreOffer(offer(GONE))
    const here = await device.read()
    expect(here.offers).toEqual([offer(CLOSED, true)])
    expect(here.records).toContainEqual(event({ title: TEXT }, RESTORED))
    expect(sentText(device)).toEqual([])

    device.answer(inAccount())
    await askStep(device.client.beginJoin(IDENTITY))
    device.answer(inAccount())
    await device.client.answerJoin("add")
    device.answer(accept(2), accept(2))
    await device.client.syncNow()
    await device.client.syncNow()
    expect(sentText(device)).toMatchObject([
      { kind: "personalEvent", record: RESTORED, set: { title: TEXT } },
    ])
  })

  it.each<[string, Memory, "add" | "doNotAdd" | null]>([
    ["the same person adds", WHO.same, "add"],
    ["the same person does not add", WHO.same, "doNotAdd"],
    ["the same person sees no sheet", WHO.same, null],
    [
      "the same person adds, from another server",
      { person: PERSON, server: "https://other.test" },
      "add",
    ],
  ])("keeps them when %s", async (_, memory, choice) => {
    const device = await phoneOf(memory)
    const account = choice ? undefined : inAccount(HERE)
    expect(await join(device, choice, account)).toEqual(OFFERS)
  })

  it.each<[string, Memory, "add" | "doNotAdd" | null]>([
    ["another person adds", WHO.another, "add"],
    ["somebody unknown adds", null, "add"],
    ["another person does not add", WHO.another, "doNotAdd"],
    ["another person sees no sheet", WHO.another, null],
    ["somebody unknown does not add", null, "doNotAdd"],
    ["somebody unknown sees no sheet", null, null],
    [
      "another person of another server does not add",
      { person: SOMEBODY, server: "https://other.test" },
      "doNotAdd",
    ],
  ])("ends them when %s", async (_, memory, choice) => {
    const device = await phoneOf(memory)
    const account = choice ? undefined : inAccount(HERE)
    expect(await join(device, choice, account)).toEqual([])
    expect(await device.client.listOffers()).toEqual([])
    // Nor in what the student may put back.
    expect(JSON.stringify(await device.read())).not.toContain(TEXT)
  })

  it.each<[string, Memory]>([
    ["another person", WHO.another],
    ["somebody unknown", null],
  ])(
    "ends them when %s starts a new account on an empty phone",
    async (_, memory) => {
      const stored = [...(memory ? joined(memory, []) : []), ...offers]
      const device = await createDevice(stored, {
        network: {
          readAccount: readAccount(ok(NO_ACCOUNT)),
          startAccount: () => Promise.resolve(ok(OPEN)),
        },
      })
      const sheet = await askStep(device.client.beginJoin(IDENTITY))
      expect(sheet).toMatchObject({ account: "notStarted" })
      device.answer(inAccount())
      const step = await device.client.answerJoin("add")
      expect(step).toMatchObject({ step: "done" })
      expect((await device.read()).offers).toEqual([])
    },
  )

  it("ends them when another person adds an event of their own", async () => {
    // The phone was emptied, so the sheet counts only what this person typed.
    const device = await phoneOf(WHO.another, [])
    const own = event({ title: "Mine" }, "mine")
    await device.save([{ do: "create", ...own }])
    device.answer(inAccount())
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet.onDevice).toMatchObject({ personalEvents: 1, tasks: 0 })
    device.answer(inAccount())
    await device.client.answerJoin("add")
    const { offers: left, records } = await device.read()
    expect(left).toEqual([])
    expect(records.map(({ record }) => record)).toEqual(["mine"])
  })

  it("ends them on a device that holds an emptied subject only", async () => {
    const subject = { kind: "subject", record: "subject-1", fields: {} }
    const device = await phoneOf(WHO.another, [subject])
    expect(await join(device, null, inAccount())).toEqual([])
  })

  it("adds a text that was brought back before the sign-in", async () => {
    const device = await phoneOf(WHO.another, [])
    await device.client.restoreOffer(offer(GONE))
    device.answer(inAccount())
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet.added).toMatchObject({ personalEvents: 1 })
    device.answer(inAccount())
    await device.client.answerJoin("add")
    expect((await device.read()).offers).toEqual([])
    device.answer(accept(1))
    await device.client.syncNow()
    expect(sentText(device)).toMatchObject([{ record: RESTORED }])
  })

  it("asks again when the sheet changed, and ends them with the answer", async () => {
    const device = await phoneOf(WHO.another)
    device.answer(inAccount())
    await askStep(device.client.beginJoin(IDENTITY))
    await device.save([{ do: "create", ...event({}, "new") }])
    device.answer(inAccount())
    await askStep(device.client.answerJoin("add"))
    expect((await device.read()).offers).toEqual(OFFERS)
    device.answer(inAccount())
    await device.client.answerJoin("doNotAdd")
    expect((await device.read()).offers).toEqual([])
  })

  it.each(["add", "doNotAdd"] as const)(
    "closes one that another device brought back, after `%s`",
    async (choice) => {
      const device = await phoneOf(WHO.same)
      const restored = event({ title: TEXT }, RESTORED)
      await join(device, choice, inAccount(restored))
      device.answer(accept(choice === "add" ? 2 : 1))
      await device.client.syncNow()
      expect((await device.read()).offers).toEqual([offer(CLOSED, true)])
    },
  )

  it.each<[string, Memory]>(Object.entries(WHO))(
    "changes nothing when the join of %s is cancelled",
    async (_, memory) => {
      const device = await phoneOf(memory)
      const before = await device.read()
      device.answer(inAccount(task("of the account")))
      await askStep(device.client.beginJoin(IDENTITY))
      await device.client.cancelJoin()
      const { revision: _then, ...is } = await device.read()
      const { revision: _now, ...was } = before
      expect(is).toEqual(was)
    },
  )

  it("sends nothing of them before the student brings one back", async () => {
    const device = await phoneOf(WHO.same)
    await join(device, "add")
    device.answer(accept(2))
    await device.client.syncNow()
    const sent = device.requests.flatMap(({ changes }) => changes)
    expect(sent.map(({ record }) => record)).toEqual(["here"])
    expect(JSON.stringify(device.requests)).not.toContain(TEXT)

    await device.client.restoreOffer(offer(GONE))
    device.answer(accept(3))
    await device.client.syncNow()
    expect(sentText(device)).toMatchObject([{ record: RESTORED }])
  })

  it("erases everything in a browser when the account ends", async () => {
    const device = await createDevice([...joined(), ...offers], {
      whenDeleted: "removeData",
    })
    await device.client.accountDeleted()
    const { records, queue, offers: left } = await device.read()
    expect([records, queue, left]).toEqual([[], [], []])
  })

  it("asks about them when the data is removed after another join", async () => {
    const device = await phoneOf(WHO.same)
    await join(device, "doNotAdd")
    device.answer(page({ position: 3 }))
    const list = await device.client.prepareSignOut()
    expect(list).toMatchObject({ waiting: [], offered: OFFERS, count: 2 })
    expect(await device.client.signOut("remove", "old")).toMatchObject({
      step: "ask",
    })
    await device.client.signOut("remove", list.revision)
    expect((await device.read()).offers).toEqual([])
  })

  it("asks about them before the copy is put back", async () => {
    const device = await createDevice([
      { do: "put", ...HERE },
      { do: "setAside", savedAt: iso(NOW) },
      ...joined({}, []),
      ...offers,
    ])
    await device.client.accountDeleted()
    await device.client.closeAccountDeleted()
    const step = await device.client.putBack("old")
    expect(step).toMatchObject({ step: "ask", list: { offered: OFFERS } })
    const { revision } = await device.read()
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    expect((await device.read()).offers).toEqual([])
  })

  it("opens no sheet for them, and does not count them", async () => {
    const alone = await phoneOf(null, [])
    expect(await join(alone, null)).toEqual([])
    const device = await phoneOf(WHO.same)
    device.answer(inAccount(task("of the account")))
    const sheet = await askStep(device.client.beginJoin(IDENTITY))
    expect(sheet).toMatchObject({
      onDevice: { personalEvents: 1, tasks: 0 },
      added: { personalEvents: 1, tasks: 0 },
    })
  })
})

describe("whose data an erased account leaves", () => {
  const SOMEBODY_ELSE = "b".repeat(32)
  const again = { id: OTHER_ACCOUNT, createdAt: "2026-10-01T08:00:00Z" }

  /** A restore erased the account that `PERSON` joined, and the device knows. */
  const erased = async (person: string) => {
    const device = await createDevice(joined({}, [event()]), {
      network: {
        readAccount: readAccount(ok({ person, status: "none", account: null })),
        startAccount: () =>
          Promise.resolve(ok({ person, status: "open", account: again })),
      },
    })
    device.answer(() => ({
      status: "error",
      code: "ACCOUNT_NOT_STARTED",
      retryAfter: null,
    }))
    await device.client.syncNow()
    expect(device.client.getState().status).toBe("notStarted")
    return device
  }

  it("says it to somebody else, although the end of the session was never written", async () => {
    const { client } = await erased(SOMEBODY_ELSE)
    const sheet = await askStep(
      client.beginJoin({ ...IDENTITY, person: SOMEBODY_ELSE }),
    )
    expect(sheet.isFromOtherAccount).toBe(true)
  })

  it.each([
    ["who is still signed in", false],
    ["who signed out and kept the data", true],
  ])("does not say it to the student %s", async (_, isSignedOut) => {
    const { client } = await erased(PERSON)
    if (isSignedOut) await client.signOut("keep")
    const sheet = await askStep(client.beginJoin(IDENTITY))
    expect(sheet.isFromOtherAccount).toBe(false)
  })

  it("remembers who joins the next account", async () => {
    const { answer, client, read } = await erased(SOMEBODY_ELSE)
    await askStep(client.beginJoin({ ...IDENTITY, person: SOMEBODY_ELSE }))
    expect((await read()).memory?.person).toBe(PERSON)
    answer(page({ restores: [], position: 0, count: 0 }))
    expect((await client.answerJoin("add")).step).toBe("done")
    expect((await read()).memory).toMatchObject({
      account: OTHER_ACCOUNT,
      person: SOMEBODY_ELSE,
    })
  })

  // The real server answers it until the login of a deleted account is erased.
  // The model of the simulator never does: see `startAccount` there.
  describe.each(["keepData", "removeData"] as const)(
    "when a deleted account stops the joining, with `%s`",
    (whenDeleted) => {
      const DELETED = () =>
        ({
          status: "error",
          code: "ACCOUNT_DELETED",
          retryAfter: null,
        }) as const

      it.each([
        ["at the start", () => Promise.resolve(DELETED()), 0],
        [
          "about the new account, during its download",
          () => Promise.resolve(ok({ ...OPEN, account: again })),
          1,
        ],
      ] as const)(
        "keeps the erased account and its waiting edit: %s",
        async (_, startAccount, downloads) => {
          const { answer, client, read, requests } = await createDevice(
            joined(
              { lastError: "ACCOUNT_NOT_STARTED" },
              [event({ title: "Not sent" })],
              [row({})],
            ),
            {
              whenDeleted,
              network: { readAccount: readAccount(ok(NONE)), startAccount },
            },
          )
          const before = await read()
          answer(DELETED)

          await askStep(client.beginJoin(IDENTITY))
          const step = await client.answerJoin("add")

          expect(step).toEqual({ step: "failed", reason: "unavailable" })
          expect(requests.map(({ account }) => account)).toEqual(
            Array.from({ length: downloads }, () => OTHER_ACCOUNT),
          )
          const { records, queue, memory, download } = await read()
          expect(records).toEqual(before.records)
          expect(queue).toEqual(before.queue)
          expect(queue).toHaveLength(1)
          expect(memory).toEqual(before.memory)
          expect(memory?.account).toBe(ACCOUNT)
          expect(download).toBeNull()
        },
      )
    },
  )

  it("keeps the person after a restore, and forgets it with the data", async () => {
    const { answer, client, read } = await createDevice(joined({}, [event()]))
    answer(restart(EPOCH_B, []))
    answer(
      page({
        epoch: EPOCH_B,
        restores: [],
        records: [live(event(), 5)],
        position: 5,
      }),
    )
    await client.syncNow()
    expect((await read()).memory).toMatchObject({
      epoch: EPOCH_B,
      person: PERSON,
    })
    const { revision } = await client.prepareSignOut()
    await client.signOut("remove", revision)
    expect((await read()).memory).toBeNull()
  })
})

describe("putting back what was there before the account", () => {
  const BEFORE = event({ title: "Before the account" })
  const createJoined = async (
    rows: readonly QueueRow[],
    memory: Partial<SyncMemory> = {},
    title = "Typed",
  ) => {
    const device = await createDevice([
      { do: "put", ...BEFORE },
      { do: "setAside", savedAt: iso(NOW) },
      ...joined(memory, [event({ title })], rows),
    ])
    return { device, apply: vi.spyOn(device.storage, "apply") }
  }

  it("asks again and writes nothing when something was typed meanwhile", async () => {
    const { device, apply } = await createJoined([])
    const { revision } = await device.read()
    await device.save([setTitle("Typed after the list")])
    apply.mockClear()
    expect(await device.client.putBack(revision)).toMatchObject({
      step: "ask",
      list: { count: 1, revision: (await device.read()).revision },
    })
    expect(apply).not.toHaveBeenCalled()
  })

  it("is one write of one operation", async () => {
    const { device, apply } = await createJoined([row({})])
    const { revision } = await device.read()
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    expect(apply.mock.calls).toEqual([[[{ do: "putBack" }], revision]])
    expect((await device.read()).records).toEqual([BEFORE])
  })

  it("writes nothing when nothing was set aside", async () => {
    const device = await createDevice(joined({}, [event()], [row({})]))
    const apply = vi.spyOn(device.storage, "apply")
    const { revision } = await device.read()
    expect(await device.client.putBack(revision)).toEqual({ step: "done" })
    expect(apply).not.toHaveBeenCalled()
  })

  const answers = (count: number) => [
    page({
      position: 42,
      results: [{ id: row({}).id, status: "ok", version: 42 }],
      records: [live(event({ title: "From the account" }), 42)],
    }),
    page({ position: 42, count }),
    page({ position: 42, count, restores: [] }),
    page({ position: 42, count }),
  ]
  type Sync = { title?: string; count?: number; format?: number }
  it.each<[what: string, sync: Sync]>([
    ["sends a change", { count: 1 }],
    ["puts aside a text too long to send", { title: "x".repeat(2_000_000) }],
    ["counts another number of items than the account", { count: 5 }],
    ["comes after an update of the app", { format: 0 }],
  ])(
    "is the last write, at any moment of a sync that %s",
    async (_, { title = "Typed", count = 1, format = 1 }) => {
      const play = async (wait: number, steps: number) => {
        const { device, apply } = await createJoined(
          [row({})],
          { format },
          title,
        )
        makeSlow(device.storage, wait)
        const client = device.openTab()
        device.answer(...answers(count))
        const { revision } = await device.read()
        await client.start()
        const syncing = client.syncNow()
        for (let step = 0; step < steps; step += 1) await Promise.resolve()

        const sent = device.requests.length
        let answer = await client.putBack(revision)
        while (answer.step === "ask")
          answer = await client.putBack(answer.list.revision)
        await syncing
        const when = `each answer after ${wait}, put back after ${steps}`
        expect(apply.mock.lastCall?.[0], when).toEqual([{ do: "putBack" }])
        expect(device.requests.length, when).toBe(sent)
        const { records, memory, queue } = await device.read()
        expect({ records, memory, queue }, when).toEqual({
          records: [BEFORE],
          memory: null,
          queue: [],
        })
      }
      for (const wait of [0, 2])
        for (let steps = 0; steps < 100; steps += 1) await play(wait, steps)
    },
  )
})
