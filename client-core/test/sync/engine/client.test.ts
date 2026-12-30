import { describe, expect, it, vi } from "vitest"
import type {
  ChangeResult,
  ErrorCode,
  Fields,
  OfferedText,
  QueueRow,
  SyncRequest,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import {
  ACCOUNT,
  createDevice,
  EPOCH_A,
  EPOCH_B,
  EVENT,
  event,
  FIELDS,
  iso,
  joined,
  live,
  MEMORY,
  NOW,
  ok,
  OFFLINE,
  page,
  PERSON,
  row,
  setTitle,
  TASK,
  task,
} from "./device"

type Device = Awaited<ReturnType<typeof createDevice>>

const DAY = 24 * 60 * 60 * 1000
const failsWith =
  (code: ErrorCode, retryAfter: number | null = null) =>
  () =>
    ({ status: "error", code, retryAfter }) as const

describe("one sync", () => {
  it("runs once at a time, and once more for a call meanwhile", async () => {
    const device = await createDevice(joined())
    device.answer(page(), page(), page(), page())
    const { client } = device
    const [first, second, third] = [
      client.syncNow(),
      client.syncNow(),
      client.syncNow(),
    ]
    expect(second).toBe(third)
    await Promise.all([first, second, third])
    expect(device.requests).toHaveLength(2)
  })

  it("sends the edits typed during the run before it ends", async () => {
    const device = await createDevice(joined())
    device.answer(
      async () => {
        await device.save([setTitle("Typed meanwhile")])
        return ok(page())
      },
      ({ changes }) =>
        ok(
          page({
            results: changes.map(({ id }) => ({
              id,
              status: "ok",
              version: 42,
            })),
            records: [live(event({ title: "Typed meanwhile" }), 42)],
            position: 42,
          }),
        ),
    )
    const { state } = await device.client.syncNow()
    expect(device.requests[1]?.changes).toMatchObject([
      { set: { title: "Typed meanwhile" } },
    ])
    expect(state.status).toBe("upToDate")
  })

  it("sends the edits of a new item right behind its creation", async () => {
    const other = task("Another task", "other")
    const rows = [
      row({ id: "other", kind: "task", record: "other", fields: ["text"] }),
      row({ id: "creation", action: "create", fields: Object.keys(FIELDS) }),
      row({ id: "between", kind: "task", record: "other", fields: ["done"] }),
      row({ id: "title", fields: ["title"] }),
      row({ id: "color", fields: ["color"] }),
    ]
    const device = await createDevice(joined({}, [event(), other], rows))
    device.answer(page())
    await device.client.syncNow()
    expect(device.requests[0]?.changes.map(({ id }) => id)).toEqual([
      "other",
      "creation",
      "title",
      "color",
      "between",
    ])
  })

  // An app that undoes a deletion gives the new item all that it had received. Each
  // app relies on this for the fields of a version newer than itself.
  it("sends a field it does not know in a creation, with the value of the item", async () => {
    const reminder = { minutes: 10 }
    const other = "30000000-0000-4000-8000-000000000003"
    const device = await createDevice(joined({}, [event({ reminder })]))
    await device.save([
      {
        do: "create",
        kind: "personalEvent",
        record: other,
        fields: { ...FIELDS, reminder },
      },
      {
        do: "change",
        kind: "personalEvent",
        record: EVENT,
        fields: { reminder: { minutes: 60 } },
      },
    ])
    const { queue } = await device.read()
    expect(queue.map(({ action, fields }) => [action, fields])).toEqual([
      ["create", [...Object.keys(FIELDS), "reminder"]],
      ["set", ["reminder"]],
    ])
    // It changed since: the row of the creation holds names, not values.
    await device.write({
      do: "put",
      ...event({ reminder: { minutes: 30 } }, other),
    })
    device.answer(page())
    await device.client.syncNow()
    // The change of an unknown field alone waits for a version that knows it.
    expect(device.requests[0]?.changes).toEqual([
      expect.objectContaining({
        record: other,
        set: { ...FIELDS, reminder: { minutes: 30 } },
      }),
    ])
  })

  it("sends the values that a calendar only gives back before the edits", async () => {
    const calendar = (record: string) => ({
      kind: "calendar",
      record,
      fields: { name: "Mine", visible: true, color: "#111111" },
      calendar: {
        id: `on-server-${record}`,
        token: `token-${record}`,
        name: "L3 Info",
        schoolName: null,
        lastUpdatedAt: iso(NOW),
        createdAt: iso(NOW),
      },
    })
    const ofCalendar = (record: string, more: Parameters<typeof row>[0]) =>
      row({ kind: "calendar", record, ...more })
    const rows = [
      ofCalendar("again", {
        id: "creation",
        action: "create",
        fields: ["name", "visible"],
      }),
      ofCalendar("again", { id: "edit", fields: ["color"] }),
      ofCalendar("known", { id: "given back", at: null, fields: ["color"] }),
    ]
    const device = await createDevice(
      joined({}, [calendar("again"), calendar("known")], rows),
    )
    device.answer(page())
    await device.client.syncNow()
    expect(device.requests[0]?.changes.map(({ id }) => id)).toEqual([
      "given back",
      "creation",
      "edit",
    ])
  })

  it("never downloads a value over the one that waits here", async () => {
    const waiting = row({ id: "edit" })
    const device = await createDevice(
      joined({}, [event({ title: "Mine" })], [waiting]),
    )
    device.answer(
      page({
        records: [live(event({ title: "Theirs", color: "#abcdef" }), 45)],
        position: 45,
      }),
    )
    await device.client.syncNow()
    const { records, queue } = await device.read()
    expect(records[0]?.fields).toMatchObject({
      title: "Mine",
      color: "#abcdef",
    })
    expect(queue).toEqual([waiting])
  })

  describe("in several pages", () => {
    const first = page({
      restores: [{ epoch: EPOCH_B, position: 7 }],
      records: [
        live(event({ title: "Older" }), 42),
        live(event({}, "other"), 43),
      ],
      position: 43,
      more: true,
      count: null,
    })
    const last = page({
      records: [live(event({ title: "Newer" }), 44)],
      position: 44,
      count: 2,
    })

    it("writes them all at once, with the last position", async () => {
      const device = await createDevice(joined())
      const apply = vi.spyOn(device.storage, "apply")
      const client = device.openTab()
      device.answer(first, async () => {
        expect(apply).not.toHaveBeenCalled()
        expect((await device.read()).memory).toMatchObject({ position: 41 })
        return ok(last)
      })
      await client.syncNow()
      expect(device.requests.map(({ position }) => position)).toEqual([41, 43])
      expect(apply).toHaveBeenCalledOnce()
      const { records, memory } = await device.read()
      expect(records.map(({ fields }) => fields.title)).toEqual([
        "Newer",
        FIELDS.title,
      ])
      expect(memory).toMatchObject({
        position: 44,
        restores: [{ epoch: EPOCH_B, position: 7 }],
      })
    })

    it("goes on from the last page after a failed request", async () => {
      const device = await createDevice(joined())
      device.answer(first)
      await device.client.syncNow()
      expect((await device.read()).memory).toMatchObject({ position: 41 })
      device.answer(last)
      await device.client.syncNow()
      expect(device.requests.map(({ position }) => position)).toEqual([
        41, 43, 43,
      ])
      expect((await device.read()).records).toHaveLength(2)
    })

    it("begins again when another tab went forward meanwhile", async () => {
      const device = await createDevice(joined())
      device.answer(first)
      await device.client.syncNow()
      device.answer(page({ position: 50 }))
      await device.openTab().syncNow()
      device.answer(page({ position: 50 }))
      await device.client.syncNow()
      expect(device.requests.map(({ position }) => position)).toEqual([
        41, 43, 41, 50,
      ])
      expect((await device.read()).records).toHaveLength(1)
    })

    it("begins again after the session ended", async () => {
      const device = await createDevice(joined())
      device.answer(first)
      await device.client.syncNow()
      await device.client.sessionEnded()
      expect((await device.read()).records).toHaveLength(1)
      await device.client.syncNow()
      expect(device.requests).toHaveLength(2)
    })

    it("writes a page that carries results, with the pages before it", async () => {
      const device = await createDevice(joined({}, [event()], [row({})]))
      device.answer(
        first,
        page({
          results: [{ id: row({}).id, status: "ok", version: 44 }],
          records: [live(event(), 44)],
          position: 44,
          more: true,
          count: null,
        }),
      )
      await device.client.syncNow()
      const { records, memory, queue } = await device.read()
      expect(records).toHaveLength(2)
      expect(memory).toMatchObject({ position: 44 })
      expect(queue).toEqual([])
    })

    // Another title stays in the account, and its page has not come: "Mine" is still
    // on the screen. What this device fills must not replace a title it never showed.
    it.each<[string, Partial<QueueRow>, (id: string) => ChangeResult, number]>([
      ["an edit", {}, (id) => ({ id, status: "older", version: 50 }), 44],
      [
        // It hid the other title, which came with the first page.
        "a field of a creation",
        { action: "create", at: null, fields: Object.keys(FIELDS) },
        (id) => ({ id, status: "ok", version: 51, older: ["title"] }),
        41,
      ],
    ])(
      "lets a repair lose between two pages, when %s was answered older",
      async (_, sent, toResult, seen) => {
        const waiting = row(sent)
        const other = row({ id: "other", record: "other" })
        const theirs = event({ title: "Theirs" })
        const device = await createDevice(
          joined(
            {},
            [event({ title: "Mine" }), event({}, "other")],
            [other, waiting],
          ),
        )
        const cut = { more: true, count: null } as const
        const last = { records: [live(theirs, 51)], position: 51, count: 2 }
        device.answer(
          page({
            results: [{ id: other.id, status: "ok", version: 43 }],
            records: [live(theirs, 42)],
            position: 42,
            ...cut,
          }),
          page({
            results: [toResult(waiting.id)],
            records: [live(event({}, "other"), 43)],
            position: 44,
            ...cut,
          }),
          async () => {
            const { records, memory } = await device.read()
            expect(records[0]?.fields.title).toBe("Mine")
            expect(memory).toMatchObject({ position: 44 })
            await device.save([
              {
                do: "change",
                kind: "personalEvent",
                record: EVENT,
                fields: { title: "Filled" },
                isRepair: true,
              },
            ])
            return ok(page(last))
          },
          ({ changes }) =>
            ok(
              page({
                ...last,
                results: changes.map(({ id }) => ({
                  id,
                  status: "older",
                  version: 51,
                })),
              }),
            ),
        )
        const { state } = await device.client.syncNow()
        expect(device.requests[3]?.changes).toMatchObject([
          { set: { title: "Filled" }, at: null, seen },
        ])
        const { records, queue } = await device.read()
        expect(records[0]?.fields.title).toBe("Theirs")
        expect(queue).toEqual([])
        expect(state.status).toBe("upToDate")
      },
    )
  })

  it("reads no more items than it sends or receives", async () => {
    const many = Array.from({ length: 50 }, (_, n) => event({}, `event-${n}`))
    const device = await createDevice(
      joined({}, many, [row({ record: "event-7" })]),
    )
    const read = vi.spyOn(device.storage, "read")
    const client = device.openTab()
    device.answer(
      page({
        results: [{ id: row({}).id, status: "ok", version: 42 }],
        records: [live(event({}, "event-7"), 42)],
        position: 42,
        count: 50,
      }),
    )
    // The first run after a start counts them all once.
    await client.syncNow()
    const wholeReads = () =>
      read.mock.calls.filter(([refs]) => refs === "all").length
    expect(wholeReads()).toBe(1)
    device.answer(page({ position: 42, count: 50 }))
    await client.syncNow()
    expect(wholeReads()).toBe(1)
    const most = Math.max(
      ...read.mock.calls.map(([refs]) => (refs === "all" ? 0 : refs.length)),
    )
    expect(most).toBe(1)
  })

  it("keeps an edit that this version cannot send", async () => {
    const newer = row({ id: "newer", kind: "poll", record: "1", fields: ["a"] })
    const device = await createDevice(joined({}, [event()], [newer]))
    device.answer(page())
    await device.client.syncNow()
    expect(device.requests[0]?.changes).toEqual([])
    expect((await device.read()).queue).toEqual([newer])
  })

  it("downloads everything once when the app learnt something new", async () => {
    const device = await createDevice(joined(), { format: 2 })
    device.answer(
      page({
        restores: [],
        records: [live(event({ reminder: 30 }), 12)],
        position: 41,
      }),
      page(),
      page(),
    )
    await device.client.syncNow()
    expect(device.requests[0]).toMatchObject({ epoch: EPOCH_A, position: 0 })
    const { memory, records } = await device.read()
    expect(memory?.format).toBe(2)
    expect(records[0]?.fields.reminder).toBe(30)
    await device.client.syncNow()
    expect(device.requests.slice(1).map(({ position }) => position)).toEqual([
      41, 41,
    ])
  })
})

describe("the number of items", () => {
  it("is compared once, then not again while both numbers stay", async () => {
    const device = await createDevice(joined())
    const whole = page({ restores: [], records: [live(event(), 30)], count: 2 })
    device.answer(page({ count: 2 }), whole, page({ count: 2 }))
    await device.client.syncNow()
    expect(device.requests.map(({ position }) => position)).toEqual([41, 0, 41])
    expect((await device.read()).memory?.countDifference).toEqual({
      here: 1,
      inAccount: 2,
    })
    // The app starts again.
    const client = device.openTab()
    device.answer(page({ count: 2 }))
    await client.syncNow()
    expect(device.requests).toHaveLength(4)
  })

  it("is read with what the student typed meanwhile, and the state says so", async () => {
    const device = await createDevice(joined())
    const { read } = device.storage
    let isTyped = false
    vi.spyOn(device.storage, "read").mockImplementation(async (wanted) => {
      if (wanted === "all" && !isTyped) {
        isTyped = true
        await device.save([setTitle("Typed during the count")])
      }
      return read(wanted)
    })
    const client = device.openTab()
    device.answer(page())
    const { state } = await client.syncNow()
    expect(isTyped).toBe(true)
    expect(state).toMatchObject({ status: "waiting", waiting: 1 })
  })

  it("brings back an item that the device lost", async () => {
    const device = await createDevice(joined({}, []))
    device.answer(
      page(),
      page({ restores: [], records: [live(event(), 30)] }),
      page(),
    )
    const { state } = await device.client.syncNow()
    expect((await device.read()).records).toEqual([event()])
    expect(state.status).toBe("upToDate")
  })
})

describe("an answer that is not the one expected", () => {
  it.each([
    ["UPDATE_REQUIRED", "updateRequired", null],
    ["ACCOUNT_NOT_STARTED", "notStarted", null],
    ["OTHER_ACCOUNT", "otherAccount", null],
    ["ACCOUNT_DELETED", "accountDeleted", null],
    ["SYNC_PAUSED", "paused", 5000],
    ["UNAUTHENTICATED", "paused", 5000],
  ] as const)("%s", async (code, status, retryAfterMs) => {
    const device = await createDevice(joined({}, [event()], [row({})]))
    device.answer(failsWith(code))
    const run = await device.client.syncNow()
    expect(run).toMatchObject({ state: { status }, retryAfterMs })
    expect((await device.read()).records).toEqual([event()])
  })

  it("works again by itself after the update", async () => {
    const device = await createDevice(joined({}, [event()], [row({})]))
    device.answer(
      failsWith("UPDATE_REQUIRED"),
      page({
        results: [{ id: row({}).id, status: "ok", version: 42 }],
        records: [live(event(), 42)],
        position: 42,
      }),
    )
    await device.client.syncNow()
    expect((await device.client.syncNow()).state.status).toBe("upToDate")
  })

  it("waits longer each time, and at least what the server asks", async () => {
    const device = await createDevice(joined())
    const waits = []
    for (const answer of [
      OFFLINE,
      OFFLINE,
      failsWith("TOO_MANY_REQUESTS", 60)(),
    ]) {
      device.answer(() => answer)
      waits.push((await device.client.syncNow()).retryAfterMs)
    }
    expect(waits).toEqual([5000, 10_000, 80_000])
    device.answer(page(), () => OFFLINE)
    expect((await device.client.syncNow()).retryAfterMs).toBeNull()
    expect((await device.client.syncNow()).retryAfterMs).toBe(5000)
  })

  it.each([
    [0, 2500],
    [1, 7500],
  ])(
    "spreads the devices that failed together: %s gives %s ms",
    async (random, retryAfterMs) => {
      const device = await createDevice(joined(), {
        platform: {
          now: () => NOW,
          newId: () => "50000000-0000-4000-8000-000000000001",
          random: () => random,
        },
      })
      expect(await device.client.syncNow()).toMatchObject({ retryAfterMs })
    },
  )

  it("sends half as much after a message that is too large", async () => {
    const texts = Array.from({ length: 40 }, (_, n) =>
      task("long ".repeat(200), `task-${n}`),
    )
    const rows = texts.map(({ record }) =>
      row({ id: record, kind: "task", record, fields: ["text"] }),
    )
    const device = await createDevice(joined({}, texts, rows))
    // Until it is small enough.
    const answers = Array.from({ length: 12 }, () => failsWith("TOO_LARGE"))
    device.answer(...answers)
    await device.client.syncNow()
    const sent = device.requests.map(({ changes }) => changes.length)
    expect(sent[0]).toBe(40)
    expect(sent.at(-1)).toBeLessThan(40)
    expect((await device.read()).queue).toEqual(rows)
  })

  it("removes the data of a browser when the account is deleted", async () => {
    const device = await createDevice(joined({}, [event()], [row({})]), {
      whenDeleted: "removeData",
    })
    device.answer(failsWith("ACCOUNT_DELETED"))
    const { state } = await device.client.syncNow()
    expect(state).toEqual({
      status: "accountDeleted",
      isDataKept: false,
      setAside: null,
    })
    expect((await device.read()).records).toEqual([])
    await device.client.closeAccountDeleted()
    expect(device.client.getState().status).toBe("signedOut")
  })

  it("goes through when only a part of the changes is answered", async () => {
    const rows = ["title", "color"].map((field) =>
      row({ id: field, fields: [field] }),
    )
    const device = await createDevice(joined({}, [event()], rows))
    device.answer(
      page({
        results: [{ id: "title", status: "ok", version: 42 }],
        records: [live(event(), 42)],
        position: 42,
        more: true,
        count: null,
      }),
      page({
        results: [{ id: "color", status: "ok", version: 43 }],
        records: [live(event(), 43)],
        position: 43,
      }),
    )
    const { state } = await device.client.syncNow()
    expect(device.requests[1]?.changes.map(({ id }) => id)).toEqual(["color"])
    expect(state).toMatchObject({ status: "upToDate", waiting: 0 })
  })
})

describe("the session", () => {
  it("sends nothing once it ended, and keeps recording the edits", async () => {
    const device = await createDevice(joined())
    await device.client.sessionEnded()
    await device.save([setTitle("Later")])
    const { state } = await device.client.syncNow()
    expect(device.requests).toEqual([])
    expect(state).toMatchObject({ status: "sessionEnded", since: iso(NOW) })
    expect((await device.read()).queue).toHaveLength(1)
  })

  it("belongs to one server: a queue never goes to another one", async () => {
    const device = await createDevice(joined({ server: "https://other.test" }))
    const { state } = await device.client.syncNow()
    expect(device.requests).toEqual([])
    expect(state.status).toBeDefined()
  })

  it("tells the screens once for each change, with the same object between", async () => {
    const device = await createDevice(joined())
    const listener = vi.fn()
    const stop = device.client.subscribe(listener)
    await device.client.start()
    expect(listener).toHaveBeenCalledOnce()
    expect(device.client.getState()).toBe(device.client.getState())
    expect(device.client.getState()).toMatchObject({
      supportCode: ACCOUNT.slice(0, 4) + "-" + ACCOUNT.slice(4, 8),
    })
    await device.client.start()
    expect(listener).toHaveBeenCalledOnce()
    stop()
    await device.client.signOut("keep")
    expect(listener).toHaveBeenCalledOnce()
  })
})

describe("the texts offered back", () => {
  const offer = (more: Partial<OfferedText> = {}): OfferedText => ({
    ...event({ title: "Thrown away" }),
    tasks: [task("with it")],
    deletedHere: false,
    offeredAt: iso(NOW),
    closed: false,
    restored: false,
    ...more,
  })
  const withOffer = (one: OfferedText) =>
    createDevice([...joined({}, []), { do: "offer", offer: one }])

  it("are named, and stay readable once their line is closed", async () => {
    const { client } = await withOffer(offer())
    await client.closeOffer(offer())
    expect(await client.listOffers()).toEqual([
      { ...offer({ closed: true }), name: "Thrown away" },
    ])
  })

  it("of one deletion come in the same order, whatever the storage says", async () => {
    const lines = ["b", "a", "c"].map((record) => offer({ record, tasks: [] }))
    const first = offer({ record: "z", tasks: [], offeredAt: iso(NOW - 1) })
    for (const stored of [[...lines, first], [first, ...lines].toReversed()]) {
      const { client } = await createDevice([
        ...joined({}, []),
        ...stored.map((one) => ({ do: "offer" as const, offer: one })),
      ])
      const records = (await client.listOffers()).map(({ record }) => record)
      expect(records).toEqual(["z", "a", "b", "c"])
    }
  })

  it("come back whole, under new ids, as repairs that only fill", async () => {
    const device = await withOffer(offer())
    await device.client.restoreOffer(offer())
    const { records, queue, offers } = await device.read()
    const [restored, itsTask] = records
    expect(records).toHaveLength(2)
    expect(restored?.record).not.toBe(offer().record)
    expect(itsTask?.fields.owner).toEqual({ personalEvent: restored?.record })
    expect(queue).toMatchObject([
      { action: "create", at: null, seen: 0 },
      { action: "create", at: null, seen: 0 },
    ])
    // The account may have another text of them already.
    expect(offers).toEqual([offer({ closed: true, restored: true })])
  })

  /** The account has each item, with these texts of another device. */
  const answersWith =
    (theirs: Readonly<Record<string, Fields>>) =>
    ({ changes }: SyncRequest) =>
      ok(
        page({
          results: changes.map(({ id, record }) => ({
            id,
            status: "ok" as const,
            version: 42,
            older: Object.keys(theirs[record] ?? {}),
          })),
          records: changes.map(({ kind, record, set }) =>
            live({ kind, record, fields: { ...set, ...theirs[record] } }, 42),
          ),
          position: 42,
          count: 2,
        }),
      )
  const restoredEvent = getRestoredId({ kind: "personalEvent", record: EVENT })
  const restoredTask = getRestoredId({ kind: "task", record: TASK })
  const listTexts = async ({ client }: Device) =>
    (await client.listOffers()).map(({ fields, tasks, closed }) => [
      fields.title,
      ...tasks.map((one) => one.fields.text),
      closed,
    ])

  it("are in no list while the account has not answered, and gone once it has them", async () => {
    const device = await withOffer(offer())
    await device.client.restoreOffer(offer())
    expect(await listTexts(device)).toEqual([])
    device.answer(answersWith({}))
    await device.client.syncNow()
    expect((await device.read()).offers).toEqual([])
  })

  it.each([
    ["the event", { [restoredEvent]: { title: "Theirs" } }, "Thrown away"],
    ["a task of it", { [restoredTask]: { text: "Theirs" } }, "with it"],
  ])(
    "are offered again when another device brought %s back with another text",
    async (_, theirs, lost) => {
      const device = await withOffer(offer())
      await device.client.restoreOffer(offer())
      device.setNow(NOW + 29 * DAY)
      device.answer(answersWith(theirs), page({ position: 42 }))
      await device.client.syncNow()
      const { records, offers } = await device.read()
      expect(JSON.stringify(records)).toContain("Theirs")
      expect(offers).toMatchObject([
        { tasks: [], offeredAt: iso(NOW + 29 * DAY) },
      ])
      expect(await device.client.listOffers()).toMatchObject([
        { name: lost, closed: false },
      ])
      // The next page says nothing of it.
      await device.client.syncNow()
      expect((await device.read()).offers).toEqual(offers)
    },
  )

  it("stay in the list when a part of them cannot come back", async () => {
    const device = await withOffer(offer())
    await device.write({ do: "put", ...task("Theirs", restoredTask) })
    await device.client.restoreOffer(offer())
    expect((await device.read()).offers).toEqual([offer({ closed: true })])
    expect(await listTexts(device)).toEqual([["Thrown away", "with it", true]])
  })

  it("come back once when the student presses twice", async () => {
    const device = await withOffer(offer())
    await device.client.restoreOffer(offer())
    const { revision: _, ...first } = await device.read()
    await device.client.restoreOffer(offer())
    expect(await device.read()).toMatchObject(first)
  })

  it("can be deleted, and brought back again, before the account answers", async () => {
    const device = await withOffer(offer())
    await device.client.restoreOffer(offer())
    const restored = { kind: "personalEvent", record: restoredEvent } as const
    await device.save([{ do: "delete", ...restored }])
    const { records, queue } = await device.read()
    expect(records).toEqual([])
    expect(queue).toMatchObject([{ action: "delete", ...restored, seen: 0 }])
    // The student did it, so nothing is offered again.
    expect(await listTexts(device)).toEqual([])

    // An app that undoes a deletion gives the item a new id.
    const again = "30000000-0000-4000-8000-000000000003"
    await device.save([
      { do: "create", ...event({ title: "Thrown away" }, again) },
    ])
    expect(await device.read()).toMatchObject({
      records: [{ record: again, fields: { title: "Thrown away" } }],
      queue: [{ action: "delete" }, { action: "create", record: again }],
    })
  })

  it("come back as a task alone when nothing is left of the event", async () => {
    const lonely = { ...offer(), ...task("Vitale card"), tasks: [] }
    const device = await withOffer({ ...lonely, closed: true })
    await device.client.restoreOffer(lonely)
    const { records, queue, offers } = await device.read()
    expect(records).toMatchObject([
      {
        kind: "task",
        fields: { text: "Vitale card", owner: { classId: EVENT } },
      },
    ])
    expect(queue).toMatchObject([{ action: "create", at: null, seen: 0 }])
    expect(offers).toEqual([{ ...lonely, closed: true, restored: true }])
  })

  it("come back beside the item that holds another text since", async () => {
    const device = await withOffer(offer())
    await device.client.restoreOffer(offer())
    const [restored] = (await device.read()).records
    if (!restored) throw new Error("Nothing came back")
    await device.save([
      { ...setTitle("Changed since"), record: restored.record },
    ])
    await device.write({ do: "offer", offer: offer({ closed: true }) })
    await device.client.restoreOffer(offer())
    const { records, offers } = await device.read()
    expect(records.map(({ fields }) => fields.title ?? fields.text)).toEqual([
      "Changed since",
      "with it",
      "Thrown away",
    ])
    // The task is sent already, and may lose. The event has the id that it came from.
    const { kind, fields } = offer()
    const record = getEarlierId({ kind, record: EVENT, fields })
    expect(records[2]?.record).toBe(getRestoredId({ kind, record }))
    expect(offers).toEqual([offer({ record, closed: true, restored: true })])
  })

  it.each([
    ["never had an account", null],
    ["was in an account that is deleted", { status: "deleted" } as const],
  ])(
    "come back on a device that %s, and nothing is queued",
    async (_, memory) => {
      const device = await createDevice([
        ...(memory ? joined(memory, []) : []),
        { do: "offer", offer: offer() },
      ])
      await device.client.restoreOffer(offer())
      const { records, queue, offers } = await device.read()
      expect(records).toHaveLength(2)
      expect([queue, offers]).toEqual([[], []])
    },
  )

  it("are not looked for in the records of a device without an open line", async () => {
    const line = { ...offer(), ...task("sent"), tasks: [] }
    const sent = task("sent", getRestoredId(line))
    const fields = ["owner", "text"]
    const waits = row({ ...sent, action: "create", at: null, fields })
    const stored = joined({}, [sent], [waits])
    const isRead = async (...lines: readonly OfferedText[]) => {
      const device = await createDevice([
        ...stored,
        ...lines.map((one) => ({ do: "offer", offer: one }) as const),
      ])
      device.setNow(NOW + 31 * DAY)
      const read = vi.spyOn(device.storage, "read")
      await device.openTab().start()
      return read.mock.calls.some(([refs]) => refs.length > 0)
    }
    expect(await isRead()).toBe(false)
    expect(await isRead({ ...line, closed: true })).toBe(false)
    expect(await isRead({ ...line, closed: true, restored: true })).toBe(true)
    expect(await isRead(line)).toBe(true)
  })

  it("are forgotten after 30 days, with the data set aside", async () => {
    const device = await withOffer(offer())
    await device.write({ do: "setAside", savedAt: iso(NOW) })
    device.setNow(NOW + 30 * DAY)
    await device.client.start()
    expect((await device.read()).offers).toHaveLength(1)
    device.setNow(NOW + 30 * DAY + 1)
    await device.client.start()
    const { offers, setAside } = await device.read()
    expect([offers, setAside]).toEqual([[], null])
  })

  const FULL = { field: null, reason: "account_full" } as const
  const back = { closed: true, restored: true }
  it.each([
    ["stay while their text waits for its answer", [], {}, 1],
    ["are forgotten when their text was refused", [FULL], {}, 0],
    ["stay once brought back, while their text waits", [], back, 1],
    [
      "stay once brought back, while the account refuses their text",
      [FULL],
      back,
      1,
    ],
    ["are forgotten when the student closed them", [], { closed: true }, 0],
  ])("%s, 31 days later", async (_, refused, more, left) => {
    const line = { ...offer(more), ...task("sent"), tasks: [] }
    const sent = task("sent", getRestoredId(line))
    const creation = row({
      ...sent,
      action: "create",
      fields: ["owner", "text"],
      at: null,
      refused,
    })
    const device = await createDevice([
      ...joined({}, [sent], [creation]),
      { do: "offer", offer: line },
    ])
    device.setNow(NOW + 31 * DAY)
    await device.client.start()
    expect((await device.read()).offers).toHaveLength(left)
  })
})

describe("the memory", () => {
  it("says when the last sync ended", async () => {
    const device = await createDevice(joined({ lastError: "NO_ANSWER" }))
    device.answer(page())
    await device.client.syncNow()
    expect((await device.read()).memory).toEqual({
      ...MEMORY,
      lastSyncAt: iso(NOW),
    })
  })
})

describe("joining across many pages", () => {
  const identity = {
    person: PERSON,
    method: "email" as const,
    address: "student@example.test",
  }

  it("reads the full storage and download only once on the final page, and recovers from a drop", async () => {
    let readAllCalls = 0
    let readDownloadCalls = 0
    const backing = await createDevice([])
    const wrappedStorage = {
      ...backing.storage,
      read(refs: Parameters<typeof backing.storage.read>[0]) {
        if (refs === "all") readAllCalls += 1
        return backing.storage.read(refs)
      },
      readDownload() {
        readDownloadCalls += 1
        return backing.storage.readDownload()
      },
    }
    const measured = await createDevice([], {
      storage: wrappedStorage,
      network: {
        readAccount: () =>
          Promise.resolve(
            ok({
              person: PERSON,
              status: "open",
              account: { id: ACCOUNT, createdAt: iso(NOW) },
            }),
          ),
      },
    })

    // First attempt: 3 pages downloaded, then drops on page 4.
    measured.answer(
      page({
        position: 1,
        more: true,
        count: null,
        restores: [],
        records: [live(event({}, "e-1"), 1)],
      }),
      page({
        position: 2,
        more: true,
        count: null,
        records: [live(event({}, "e-2"), 2)],
      }),
      page({
        position: 3,
        more: true,
        count: null,
        records: [live(event({}, "e-3"), 3)],
      }),
      () => OFFLINE,
    )
    const dropped = await measured.client.beginJoin(identity)
    expect(dropped).toEqual({ step: "failed", reason: "offline" })
    // Never read all records or the full download while intermediate pages arrived.
    expect(readAllCalls).toBe(0)
    expect(readDownloadCalls).toBe(0)

    // Second attempt: 4 pages finish cleanly.
    measured.answer(
      page({
        position: 1,
        more: true,
        count: null,
        restores: [],
        records: [live(event({}, "e-1"), 1)],
      }),
      page({
        position: 2,
        more: true,
        count: null,
        records: [live(event({}, "e-2"), 2)],
      }),
      page({
        position: 3,
        more: true,
        count: null,
        records: [live(event({}, "e-3"), 3)],
      }),
      page({
        position: 4,
        more: false,
        count: 4,
        records: [live(event({}, "e-4"), 4)],
      }),
    )
    const done = await measured.client.beginJoin(identity)
    expect(done.step).toBe("done")
    expect(readDownloadCalls).toBe(1)
    // One full read for comparison plus one in #finishJoining (not per intermediate page).
    expect(readAllCalls).toBe(2)
    expect((await backing.storage.read("all")).records).toHaveLength(4)
  })

  it("handles concurrent local edits, epoch restarts, empty accounts, and stale-apply retries cleanly", async () => {
    // 1. Concurrent local edits mid-join + server epoch restart mid-join
    let readAllCalls = 0
    let readDownloadCalls = 0
    const backing = await createDevice([])
    const wrappedStorage = {
      ...backing.storage,
      read(refs: Parameters<typeof backing.storage.read>[0]) {
        if (refs === "all") readAllCalls += 1
        return backing.storage.read(refs)
      },
      readDownload() {
        readDownloadCalls += 1
        return backing.storage.readDownload()
      },
    }
    const measured = await createDevice([], {
      storage: wrappedStorage,
      network: {
        readAccount: () =>
          Promise.resolve(
            ok({
              person: PERSON,
              status: "open",
              account: { id: ACCOUNT, createdAt: iso(NOW) },
            }),
          ),
      },
    })
    measured.answer(
      async () => {
        // Student creates a local event while page 1 is in flight.
        await backing.storage.save([
          {
            do: "create",
            kind: "personalEvent",
            record: "local-during-join",
            fields: { ...FIELDS, title: "Typed mid-join" },
          },
        ])
        return ok(
          page({
            position: 1,
            more: true,
            count: null,
            restores: [],
            records: [live(event({}, "e-1"), 1)],
          }),
        )
      },
      // Server restarts with a new epoch mid-join.
      () =>
        ok({
          epoch: EPOCH_B,
          restart: true,
          restores: [],
          results: [],
          records: [],
          position: 0,
          more: false,
          count: null,
        }),
      page({
        epoch: EPOCH_B,
        position: 1,
        more: true,
        count: null,
        restores: [],
        records: [live(event({}, "e-b1"), 1)],
      }),
      page({
        epoch: EPOCH_B,
        position: 2,
        more: false,
        count: 2,
        records: [live(event({}, "e-b2"), 2)],
      }),
    )
    const step = await measured.client.beginJoin(identity)
    // Sheet asks because student added "local-during-join" concurrently mid-download.
    expect(step.step).toBe("ask")
    // Full read and download read happened only once (on final page of epoch B).
    expect(readAllCalls).toBe(1)
    expect(readDownloadCalls).toBe(1)

    // Answer join while another local edit races right before apply (forcing a stale retry).
    let injectedStaleEdit = false
    const origApply = wrappedStorage.apply
    wrappedStorage.apply = async (ops, rev) => {
      if (!injectedStaleEdit && ops.some((op) => op.do === "remember")) {
        injectedStaleEdit = true
        await backing.storage.save([
          {
            do: "create",
            kind: "personalEvent",
            record: "local-during-apply",
            fields: { ...FIELDS, title: "Typed mid-apply" },
          },
        ])
      }
      return origApply(ops, rev)
    }
    measured.answer(
      page({
        epoch: EPOCH_B,
        position: 1,
        more: true,
        count: null,
        restores: [],
        records: [live(event({}, "e-b1"), 1)],
      }),
      page({
        epoch: EPOCH_B,
        position: 2,
        more: false,
        count: 2,
        records: [live(event({}, "e-b2"), 2)],
      }),
    )
    const askAgain = await measured.client.answerJoin("add")
    // The new local edit changed the sheet counts, so the engine asks again with updated counts.
    expect(askAgain.step).toBe("ask")
    measured.answer(
      page({
        epoch: EPOCH_B,
        position: 1,
        more: true,
        count: null,
        restores: [],
        records: [live(event({}, "e-b1"), 1)],
      }),
      page({
        epoch: EPOCH_B,
        position: 2,
        more: false,
        count: 2,
        records: [live(event({}, "e-b2"), 2)],
      }),
    )
    const done = await measured.client.answerJoin("add")
    expect(done.step).toBe("done")
    const finalRecords = (await backing.storage.read("all")).records
    expect(finalRecords.map(({ record }) => record).sort()).toEqual([
      "e-b1",
      "e-b2",
      "local-during-apply",
      "local-during-join",
    ])

    // 2. Empty open account (count: 0) completes cleanly with 1 readDownload().
    let emptyReadAll = 0
    let emptyReadDownload = 0
    const emptyBacking = await createDevice([])
    const emptyMeasured = await createDevice([], {
      storage: {
        ...emptyBacking.storage,
        read(refs: Parameters<typeof emptyBacking.storage.read>[0]) {
          if (refs === "all") emptyReadAll += 1
          return emptyBacking.storage.read(refs)
        },
        readDownload() {
          emptyReadDownload += 1
          return emptyBacking.storage.readDownload()
        },
      },
      network: {
        readAccount: () =>
          Promise.resolve(
            ok({
              person: PERSON,
              status: "open",
              account: { id: ACCOUNT, createdAt: iso(NOW) },
            }),
          ),
      },
    })
    emptyMeasured.answer(
      page({ position: 0, more: false, count: 0, restores: [], records: [] }),
    )
    const emptyDone = await emptyMeasured.client.beginJoin(identity)
    expect(emptyDone.step).toBe("done")
    expect(emptyReadDownload).toBe(1)
    expect(emptyReadAll).toBe(2)
  })
})
