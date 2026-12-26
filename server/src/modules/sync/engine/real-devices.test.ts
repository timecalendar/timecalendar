import { randomUUID } from "node:crypto"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { sizeOf } from "modules/sync/engine/sync-item"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { eventChange } from "test-utils/sync/sync-state"
import { createRealDevice, SupportApp } from "test-utils/support/support-app"

// The engine of the apps and this server, for what the simulator cannot choose:
// requests at the same moment, and messages of 1 MB.

type Device = Awaited<ReturnType<typeof createRealDevice>>

const KB = 1024

describe("devices with the engine of the apps", () => {
  const test = new SupportApp()
  let student: { id: string; subject: string }

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    student = await test.addStudent()
  })

  const openDevice = (
    options?: Parameters<typeof createRealDevice>[2],
  ): Promise<Device> => createRealDevice(test, student, options)

  const addEvent = (record: string, set: Record<string, unknown> = {}) => ({
    do: "create",
    kind: "personalEvent",
    record,
    fields: eventChange("", record, set).set,
  })
  const setTitle = (record: string, title: string) => ({
    do: "change",
    kind: "personalEvent",
    record,
    fields: { title },
  })

  const itemsOf = async (device: Device) => {
    const { records } = await device.read()
    return records
      .map(({ kind, record, fields }) => ({ kind, record, fields }))
      .sort((a, b) => (a.record < b.record ? -1 : 1))
  }

  describe("two requests that end in another order", () => {
    it("gives every device everything, whichever ends first", async () => {
      const devices = await Promise.all(
        Array.from({ length: 8 }, () => openDevice()),
      )
      const [first] = devices
      await first.save([addEvent("shared")])
      await first.sync()
      await Promise.all(devices.map((device) => device.sync()))

      for (let round = 0; round < 5; round++) {
        await Promise.all(
          devices.map((device, index) =>
            device.save([
              addEvent(`event ${round} of ${index}`),
              setTitle("shared", `${round} of ${index}`),
            ]),
          ),
        )
        await Promise.all(devices.map((device) => device.sync()))
      }
      await Promise.all(devices.map((device) => device.sync()))

      const items = await itemsOf(first)
      expect(items).toHaveLength(1 + 5 * devices.length)
      for (const device of devices) {
        expect(await itemsOf(device)).toEqual(items)
        expect((await device.read()).queue).toEqual([])
      }
    })

    it("does not go back when the first answer comes last", async () => {
      let release = () => {}
      const gate = new Promise<void>((resolve) => (release = resolve))
      let hasAnswered = () => {}
      const answered = new Promise<void>((resolve) => (hasAnswered = resolve))
      let isFirst = true
      const other = await openDevice()
      const device = await openDevice({
        beforeAnswer: async () => {
          if (!isFirst) return
          isFirst = false
          hasAnswered()
          await gate
        },
      })
      const syncTab = await device.openTab()

      await other.save([addEvent("event", { title: "old" })])
      await other.sync()
      const slow = device.sync()
      await answered
      await other.save([setTitle("event", "new"), addEvent("later")])
      await other.sync()
      expect(await syncTab()).toBe("upToDate")
      const { memory } = await device.read()
      const items = await itemsOf(device)
      expect(items).toMatchObject([
        { record: "event", fields: { title: "new" } },
        { record: "later" },
      ])

      release()
      expect(await slow).toBe("upToDate")
      expect(await itemsOf(device)).toEqual(items)
      expect((await device.read()).memory?.position).toBe(memory?.position)
    })
  })

  it("sends and downloads more than two messages of 1 MB", async () => {
    const first = await openDevice()
    await first.save(
      Array.from({ length: 230 }, (_, index) =>
        addEvent(`event ${index}`, { description: "é".repeat(5000) }),
      ),
    )
    expect(await first.sync()).toBe("upToDate")
    const second = await openDevice()
    expect(await second.sync()).toBe("upToDate")

    const items = await itemsOf(second)
    expect(items).toHaveLength(230)
    expect(items).toEqual(await itemsOf(first))
    for (const { requests, answers } of [first, second]) {
      expect(answers.length).toBeGreaterThanOrEqual(3)
      for (const message of [...requests, ...answers])
        expect(sizeOf(message)).toBeLessThanOrEqual(SYNC_LIMITS.messageBytes)
    }
    // The pages are full, but the last one.
    for (const page of second.answers.slice(0, -1))
      expect(sizeOf(page)).toBeGreaterThan(SYNC_LIMITS.messageBytes - 11 * KB)
  })

  it("keeps a calendar added again in the request that removes the first one", async () => {
    const { token, id } = await calendarFactory().create()
    const add = (record: string) => ({
      do: "create",
      kind: "calendar",
      record,
      fields: { name: record, visible: true },
      calendar: { id, token },
    })
    const first = await openDevice()
    const second = await openDevice()
    await first.save([add("old")])
    await first.sync()
    await second.sync()

    // The new one first: the engine has to put the removal before it.
    await first.save([add("new")])
    await first.save([{ do: "delete", kind: "calendar", record: "old" }])
    first.requests.length = 0
    first.answers.length = 0
    expect(await first.sync()).toBe("upToDate")
    expect(first.requests[0].changes).toMatchObject([
      { record: "old", delete: true },
      { record: "new", set: { name: "new" } },
    ])
    expect(first.answers[0].results).toMatchObject([
      { status: "ok" },
      { status: "ok" },
    ])
    await second.sync()
    for (const device of [first, second])
      expect((await device.read()).records).toMatchObject([
        { kind: "calendar", record: "new", calendar: { id } },
      ])
  })

  it("shows on every device the new link of a calendar that stopped", async () => {
    const importLink = async (name: string) => {
      const { id, token } = await calendarFactory().create({ name })
      return { id, token }
    }
    const [old, next] = [await importLink("old"), await importLink("next")]
    const first = await openDevice()
    const second = await openDevice()
    const item = { kind: "calendar", record: "mine" }
    const fields = { name: "Typed", visible: true }
    await first.save([{ do: "create", ...item, fields, calendar: old }])
    await first.sync()
    await second.sync()

    const takeNextLink = async (shown: { id: string }) => {
      const edit = { ...item, fields: { visible: true }, calendar: next }
      await first.save([{ do: "create", ...edit }])
      expect(await first.sync()).toBe("upToDate")
      await second.sync()
      for (const device of [first, second])
        expect(await device.read()).toMatchObject({
          queue: [],
          records: [{ ...item, fields, calendar: { id: shown.id } }],
        })
    }
    // It works, so it stays, also on the device that has another link.
    await takeNextLink(old)

    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000)
    await test.db.manager.update(Calendar, old.id, {
      lastUpdatedAt: daysAgo(7),
    })
    await test.db.manager.save(CalendarRefresh, {
      calendarId: old.id,
      host: "ade.example.test",
      linkHash: old.id,
      failingSince: daysAgo(6),
      failedDays: 3,
    })
    await takeNextLink(next)
  })

  it("sends more changes than one request may name, and every device follows", async () => {
    // Edited without a network many times: 500 ids each, the first ten fill it.
    const names = Array.from({ length: 11 }, (_, index) => `event ${index}`)
    const first = await openDevice()
    const at = new Date().toISOString()
    await first.write(
      ...names.flatMap((record) => {
        const { kind, fields } = addEvent(record)
        const row = {
          kind,
          record,
          id: randomUUID(),
          action: "create",
          fields: Object.keys(fields),
          at,
          seen: 0,
          replaces: Array.from({ length: 499 }, () => randomUUID()),
          accepted: null,
          refused: [],
        }
        return [
          { do: "put", kind, record, fields },
          { do: "queue", row },
        ]
      }),
    )

    expect(await first.sync()).toBe("upToDate")
    expect(first.requests[0].changes).toHaveLength(11)
    expect(first.answers[0]).toMatchObject({ more: true, count: null })
    expect(first.answers[0].results).toHaveLength(10)
    expect((await first.read()).queue).toEqual([])
    const second = await openDevice()
    await second.sync()
    expect(await itemsOf(second)).toHaveLength(11)
    expect(await itemsOf(second)).toEqual(await itemsOf(first))
  })

  it("keeps on the device what a full account refuses, and sends the rest", async () => {
    const first = await openDevice()
    await first.save([addEvent("old")])
    await first.sync()
    await test.db.query(
      `UPDATE "account" SET "storedBytes" = $1 WHERE "id" = $2`,
      [SYNC_LIMITS.accountBytes, student.id],
    )
    await first.save([addEvent("new"), setTitle("old", "typed later")])
    await first.sync()

    const { records, queue } = await first.read()
    expect(records).toHaveLength(2)
    expect(queue).toMatchObject([
      { record: "new", refused: [{ reason: "account_full" }] },
    ])
    const second = await openDevice()
    await second.sync()
    expect(await itemsOf(second)).toMatchObject([
      { record: "old", fields: { title: "typed later" } },
    ])
  })

  // The deletion of a changed date says again that its date is hidden.
  it.each([
    { name: "an account", storedBytes: null },
    { name: "a full account", storedBytes: SYNC_LIMITS.accountBytes },
  ])(
    "keeps in $name a value said again after another device replaced it",
    async ({ storedBytes }) => {
      const first = await openDevice()
      const second = await openDevice()
      await first.save([addEvent("event"), setTitle("event", "Match")])
      await first.sync()
      await second.sync()
      if (storedBytes !== null)
        await test.db.query(
          `UPDATE "account" SET "storedBytes" = $1 WHERE "id" = $2`,
          [storedBytes, student.id],
        )

      await second.save([setTitle("event", "Club")])
      await new Promise((resolve) => setTimeout(resolve, 5))
      // One edit of an app: it saves no value that is there already.
      await first.save([setTitle("event", "Club"), setTitle("event", "Match")])
      for (const device of [first, second, first]) await device.sync()

      for (const device of [first, second]) {
        expect(await itemsOf(device)).toMatchObject([
          { record: "event", fields: { title: "Match" } },
        ])
        expect((await device.read()).queue).toEqual([])
      }
    },
  )

  // D02, loss 13, and what support can still do then (`server/README.md`).
  it("gives back a calendar removed on a device that had not received a copy", async () => {
    const { token, id } = await calendarFactory().create()
    const add = (record: string) => ({
      do: "create",
      kind: "calendar",
      record,
      fields: { name: record, visible: true },
      calendar: { id, token },
    })
    const calendarsOf = async (device: Device) => {
      await device.sync()
      return itemsOf(device)
    }
    const first = await openDevice()
    const second = await openDevice()
    await second.sync()
    await first.save([add("old")])
    await first.sync()
    await second.save([add("copy")])
    expect(await calendarsOf(second)).toMatchObject([{ record: "old" }])

    await first.save([{ do: "delete", kind: "calendar", record: "old" }])
    expect(await calendarsOf(first)).toEqual([])
    expect(await calendarsOf(second)).toEqual([])

    const { output } = await test.run([
      "deleted-items",
      "--account",
      student.id,
    ])
    expect(output).toContain("Items that can come back: 1")
    const [reference] = output.split(", calendar, deleted")
    const done = await test.change(
      "bring-back",
      student.id,
      "--item",
      reference.trim(),
    )
    expect(done.output).toContain("Items brought back: 1")
    for (const device of [first, second])
      expect(await calendarsOf(device)).toEqual([
        {
          kind: "calendar",
          record: "old",
          fields: { name: "old", visible: true },
        },
      ])
  })

  // Support takes the deletion back, and the server still remembers `gone` for that edit.
  it("keeps an event that support brought back, and offers the text of a copied phone", async () => {
    const event = { kind: "personalEvent", record: "event" }
    let typeMeanwhile = () => Promise.resolve()
    const phone = await openDevice({ beforeAnswer: () => typeMeanwhile() })
    await phone.save([addEvent("event", { title: "old" })])
    await phone.sync()
    const at = new Date().toISOString()
    const { position } = phone.answers[0]
    const send = (change: object) =>
      test.sync(student, [{ ...event, at, seen: position, ...change }])

    await send({ id: "deletion", delete: true })
    await phone.save([setTitle("event", "first")])
    const [{ id }] = (await phone.read()).queue as { id: string }[]
    const copy = { id: "copy", replaces: [id], set: { title: "second" } }
    expect((await send(copy)).results).toMatchObject([{ status: "gone" }])
    const { output } = await test.run([
      "deleted-items",
      "--account",
      student.id,
    ])
    const [reference] = output.split(", personalEvent, deleted")
    await test.change("bring-back", student.id, "--item", reference.trim())

    typeMeanwhile = async () => {
      typeMeanwhile = () => Promise.resolve()
      const owner = { personalEvent: "event" }
      const task = { owner, text: "calculator", done: false, position: "a0" }
      await phone.save([
        { do: "change", ...event, fields: { color: "#FF0000" } },
        { do: "create", kind: "task", record: "task", fields: task },
      ])
    }
    await phone.sync()
    const answer = phone.answers.find(({ results }) =>
      results.some((one) => one.id === id),
    )
    expect(answer).toMatchObject({
      results: [{ id, status: "gone" }],
      records: [{ ...event, fields: { title: "old" } }],
    })
    await phone.sync()
    expect(await phone.read()).toMatchObject({
      queue: [],
      records: [
        { ...event, fields: { title: "old", color: "#FF0000" } },
        { record: "task", fields: { text: "calculator" } },
      ],
      offers: [{ ...event, fields: { title: "first" } }],
    })
  })

  describe("the edits of a new item", () => {
    /** An item, then its title typed again, both still on the device. */
    const addThenEdit = (device: Device, record = "new") =>
      Promise.all([
        device.save([addEvent(record, { title: "first" })]),
        device.save([setTitle(record, "last")]),
      ])

    it("come back with its creation, in one answer", async () => {
      const device = await openDevice()
      await device.save([addEvent("before")])
      await addThenEdit(device)
      await device.save([addEvent("after")])
      expect(await device.sync()).toBe("upToDate")

      const [{ changes }] = device.requests
      expect(changes.map(({ record }) => record)).toEqual([
        "before",
        "new",
        "new",
        "after",
      ])
      expect(device.answers[0].results.map(({ status }) => status)).toEqual([
        "ok",
        "ok",
        "ok",
        "ok",
      ])
    })

    it("are cut from it only by a message that is full", async () => {
      // An account that fills almost the first page of a new device.
      const filler = await openDevice()
      const roomLeft = async () => {
        const device = await openDevice()
        await device.sync()
        return SYNC_LIMITS.messageBytes - sizeOf(device.answers[0])
      }
      const fill = (record: string, length: number) =>
        filler.save([addEvent(record, { description: "x".repeat(length) })])
      for (let index = 0; index < 96; index++)
        await fill(`filler ${index}`, 10_000)
      await filler.sync()
      for (let index = 96; (await roomLeft()) > 9 * KB; index++) {
        await fill(`filler ${index}`, 5000)
        await filler.sync()
      }
      // The last item grows, so that a new device finds this room.
      await fill("last", 1)
      await filler.sync()
      let length = 1
      const cuts: { results: number; room: number }[] = []
      for (let room = 625; room >= 250; room -= 25) {
        length += (await roomLeft()) - room
        await filler.save([
          {
            ...setTitle("last", ""),
            fields: { description: "x".repeat(length) },
          },
        ])
        await filler.sync()
        const record = `new ${room}`
        const device = await openDevice()
        await addThenEdit(device, record)
        expect(await device.sync()).toBe("upToDate")
        const cut = device.answers.find(({ results }) => results.length > 0)!
        cuts.push({
          results: cut.results.length,
          room: SYNC_LIMITS.messageBytes - sizeOf(cut),
        })
        const other = await openDevice()
        await other.sync()
        const { records } = await other.read()
        expect(records.find((one) => one.record === record)).toMatchObject({
          fields: { title: "last" },
        })
      }
      const alone = cuts.filter(({ results }) => results === 1)
      expect(new Set(cuts.map(({ results }) => results))).toEqual(
        new Set([1, 2]),
      )
      // A result is about 80 bytes: there was no room for the second one.
      for (const { room } of alone) expect(room).toBeLessThan(150)
    })
  })
})
