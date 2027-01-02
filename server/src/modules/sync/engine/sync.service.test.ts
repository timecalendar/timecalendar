import { addDays } from "date-fns"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"
import { sizeOf, storedSizeOf } from "modules/sync/engine/sync-item"
import {
  CHANGE_IDS_PER_REQUEST,
  SyncService,
} from "modules/sync/engine/sync.service"
import { EDITED_ACCOUNT_BYTES } from "modules/sync/engine/sync-work"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import type { SyncAnswer } from "modules/sync/models/sync-message.model"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncMetrics } from "modules/sync/report/sync-metrics.service"
import { SyncModule } from "modules/sync/sync.module"
import createTestModule from "test-utils/create-test-module"
import {
  calendarChange,
  createAccount,
  eventChange,
  personOf,
  readState,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { DataSource, type EntityManager } from "typeorm"

const ALICE = personOf("alice")
const MB = 1024 * 1024

describe("one sync", () => {
  let service: SyncService
  let metrics: SyncMetrics
  let cleanup: SyncCleanupService
  let dataSource: DataSource
  let manager: EntityManager
  let account: TestAccount

  beforeAll(async () => {
    const module = await createTestModule({ imports: [SyncModule] })
    service = module.get(SyncService)
    metrics = module.get(SyncMetrics)
    cleanup = module.get(SyncCleanupService)
    dataSource = module.get(DataSource)
    manager = dataSource.manager
  })

  beforeEach(async () => {
    account = await createAccount(dataSource)
  })

  afterEach(() => jest.restoreAllMocks())

  const send = (changes: unknown[], position = 0) =>
    service.sync(ALICE, requestOf(account, changes, position))

  const resultsOf = async (changes: unknown[]) => (await send(changes)).results

  const stored = (recordId: string) =>
    manager.findOneByOrFail(SyncRecord, { accountId: account.id, recordId })

  const setCounters = (counters: Partial<Account>) =>
    manager.update(Account, { id: account.id }, counters)

  /** Everything the database holds about accounts. */
  const everything = async () => ({
    accounts: await manager.find(Account, { order: { subject: "ASC" } }),
    records: await manager.find(SyncRecord),
    accepted: await manager.find(SyncAccepted),
  })

  const now = () => new Date().toISOString()

  const deletion = (id: string, record: string, seen = 0) => ({
    id,
    kind: "personalEvent",
    record,
    at: now(),
    seen,
    delete: true,
  })

  const subject = (id: string, record: string, set: object) => ({
    id,
    kind: "subject",
    record,
    at: now(),
    seen: 0,
    set,
  })

  const taskChange = (id: string, record: string, set: object) => ({
    ...subject(id, record, set),
    kind: "task",
  })

  /** `discardedVersions` of the deleted items of an answer, by their id. */
  const versionsIn = (records: SyncAnswer["records"]) =>
    Object.fromEntries(
      records.flatMap((one) =>
        "deleted" in one ? [[one.record, one.discardedVersions]] : [],
      ),
    )

  const refused = (
    id: string,
    reason: string,
    field: string | null = null,
  ) => ({
    id,
    status: "refused",
    refused: [{ field, reason }],
  })

  describe("asks first who sends it", () => {
    it("reads and writes nothing for the session of another person", async () => {
      await send([eventChange("one", "event")])
      const bob = await createAccount(dataSource, "bob")
      const before = await everything()

      const request = requestOf(account, [eventChange("two", "event")])
      const answer = service.sync(personOf("bob"), request)

      await expect(answer).rejects.toMatchObject({ code: "OTHER_ACCOUNT" })
      expect(await everything()).toEqual(before)
      const own = await service.sync(personOf("bob"), requestOf(bob))
      expect(own).toMatchObject({ records: [], count: 0 })
    })

    const codeOf = (subject: string, named = account) =>
      service.sync(personOf(subject), requestOf(named)).then(
        () => "answered",
        (error: { code: string }) => error.code,
      )

    it("refuses a person without an account, with a deleted one, or paused", async () => {
      const ofCarol = { ...account, id: "0d52a1f3-0000-4000-8000-00000000000c" }
      await manager.insert(ClosedAccount, {
        id: ofCarol.id,
        issuer: ALICE.issuer,
        subject: "carol",
      })
      await setCounters({ blockedAt: new Date() })

      expect(await codeOf("dave")).toBe("OTHER_ACCOUNT")
      // The answer is about the account named: she deleted only her own.
      expect(await codeOf("carol")).toBe("OTHER_ACCOUNT")
      expect(await codeOf("carol", ofCarol)).toBe("ACCOUNT_DELETED")
      expect(await codeOf("alice")).toBe("SYNC_PAUSED")
    })

    it("says that an account erased by a restore is not started", async () => {
      const erased = { ...account, id: "0d52a1f3-0000-4000-8000-000000000001" }
      const deleted = { ...account, id: "0d52a1f3-0000-4000-8000-00000000000d" }
      await manager.insert(ClosedAccount, { id: deleted.id })

      // Alice has started again since, on another device. Dave has not.
      for (const subject of ["alice", "dave"]) {
        expect(await codeOf(subject, erased)).toBe("ACCOUNT_NOT_STARTED")
        expect(await codeOf(subject, deleted)).toBe("OTHER_ACCOUNT")
      }
    })
  })

  it.each([
    ["not an object", () => [], {}],
    ["no account", requestOf, { account: undefined }],
    ["a position below zero", requestOf, { position: -1 }],
    ["a position without its epoch", requestOf, { epoch: null, position: 3 }],
    ["no date", requestOf, { sentAt: "yesterday" }],
    ["changes that are not a list", requestOf, { changes: {} }],
    ["a change without an id", requestOf, { changes: [{ kind: "task" }] }],
    ["a change id with a NUL", requestOf, { changes: [{ id: "a\0" }] }],
  ])("is refused whole with %s", async (_name, base, changed) => {
    const body = Array.isArray(base(account))
      ? []
      : Object.assign({}, base(account), changed)
    await expect(service.sync(ALICE, body)).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    })
  })

  it("remembers when a text was typed, on the clock of the server", async () => {
    const at = (time: string) => `2026-10-04T${time}Z`
    // The device is one day behind.
    const typed = async (id: string, time: string | null, title: string) => {
      const change = { ...eventChange(id, "event", { title }), seen: 100 }
      await service.sync(
        ALICE,
        {
          ...requestOf(account, [
            { ...change, at: time && `2026-10-03T${time}Z` },
          ]),
          sentAt: "2026-10-03T12:00:00Z",
        },
        new Date(at("15:00:00")),
      )
      return (await stored("event")).fieldVersions.title.typed
    }

    expect(await typed("one", "11:00:00", "One")).toBe(
      Date.parse(at("14:00:00")),
    )
    // Typed before, and sent by a device that had seen the other: just after it.
    expect(await typed("two", "10:00:00", "Two")).toBe(
      Date.parse(at("14:00:00")) + 1,
    )
    // In the future of the device itself: now.
    expect(await typed("three", "23:00:00", "Three")).toBe(
      Date.parse(at("15:00:00")),
    )
    // A repair has no time. It never makes the text look older than it was.
    expect(await typed("four", null, "Four")).toBe(
      Date.parse(at("15:00:00")) + 1,
    )
  })

  describe("the characters Postgres refuses", () => {
    it("are taken out of the texts, and the rest is saved", async () => {
      const answer = await send([
        eventChange("one", "event", {
          title: "Den\0tiste \ud83d",
          description: "cafe\u0301 📐\0",
        }),
        {
          id: "two",
          kind: "classMark",
          record: "class",
          at: now(),
          seen: 0,
          set: {
            class: {
              uid: " u\u00001 ",
              title: "Alge\u0300bre \0\ud83d",
              titleKey: "algebre",
              start: "2026-10-20T13:00:00Z",
              end: null,
              location: null,
              calendarId: "c1",
              hadTwin: false,
              newer: "\0",
            },
            hidden: true,
          },
        },
      ])

      expect(answer.results.map(({ status }) => status)).toEqual(["ok", "ok"])
      expect((await stored("event")).fields).toMatchObject({
        title: "Dentiste ",
        description: "café 📐",
      })
      // A class keeps the form of its accents: they say which class it is.
      expect((await stored("class")).fields.class).toEqual({
        uid: "u1",
        title: "Alge\u0300bre \ufffd",
        titleKey: "algebre",
        start: "2026-10-20T13:00:00Z",
        end: null,
        location: null,
        calendarId: "c1",
        hadTwin: false,
      })
    })

    it("in an id, a kind or a name refuse that change alone", async () => {
      const good = eventChange("good", "event")
      expect(
        await resultsOf([
          { ...good, id: "record", record: "ev\0ent" },
          { ...good, id: "half", record: "event\ud83d" },
          { ...good, id: "kind", kind: "personal\0Event" },
          { ...good, id: "name", set: { ...good.set, "ti\0tle": "x" } },
          { ...good, id: "replaces", replaces: ["\0"] },
          {
            ...good,
            id: "owner",
            kind: "task",
            set: {
              owner: { personalEvent: "\0" },
              text: "Lire",
              done: false,
              position: "V",
            },
          },
          good,
        ]),
      ).toEqual([
        refused("record", "invalid"),
        refused("half", "invalid"),
        refused("kind", "unknown_kind"),
        refused("name", "invalid"),
        refused("replaces", "invalid"),
        refused("owner", "invalid", "owner"),
        { id: "good", status: "ok", version: 1 },
      ])
    })
  })

  it("remembers nothing of a refused item", async () => {
    const calendar = calendarChange("calendar", "c1", "unknown token")
    expect(await resultsOf([calendar, eventChange("one", "event")])).toEqual([
      refused("calendar", "calendar_not_found"),
      { id: "one", status: "ok", version: 1 },
    ])
    expect(await manager.countBy(SyncAccepted, { accountId: account.id })).toBe(
      1,
    )
  })

  describe("the limits", () => {
    const { texts } = SYNC_LIMITS

    it("of each text count its characters, not its bytes", async () => {
      // An emoji is one character, two units of JavaScript and four bytes.
      const long = (limit: number) => "📐".repeat(limit)
      const event = eventChange("", "").set
      const cases = [
        ["subject", "rawTitle", texts.subject.rawTitle, {}],
        ["subject", "title", texts.subject.title, { rawTitle: "x" }],
        ["subject", "emoji", texts.subject.emoji, { rawTitle: "x" }],
        ["subject", "note", texts.subject.note, { rawTitle: "x" }],
        ["personalEvent", "title", texts.personalEvent.title, event],
        ["personalEvent", "location", texts.personalEvent.location, event],
        [
          "personalEvent",
          "description",
          texts.personalEvent.description,
          event,
        ],
        [
          "task",
          "text",
          texts.task.text,
          { owner: { classId: "CM" }, done: false, position: "V" },
        ],
      ] as const
      const changeOf = (index: number, more: number) => {
        const [kind, field, limit, others] = cases[index]
        const id = `${kind}-${field}-${more}`
        const set = { ...others, [field]: long(limit + more) }
        return { id, kind, record: id, at: now(), seen: 0, set }
      }
      const answers = await resultsOf(
        cases.flatMap((_case, index) => [
          changeOf(index, 0),
          changeOf(index, 1),
        ]),
      )

      expect(
        answers.map(({ refused: reasons }) => reasons?.[0] ?? null),
      ).toEqual(
        cases.flatMap(([, field]) => [null, { field, reason: "too_long" }]),
      )
    })

    it("of a position and of the texts of a class", async () => {
      const task = (id: string, position: string) => ({
        id,
        kind: "task",
        record: id,
        at: now(),
        seen: 0,
        set: { owner: { classId: "CM" }, text: "Lire", done: false, position },
      })
      const mark = (id: string, texts: object) => ({
        id,
        kind: "classMark",
        record: id,
        at: now(),
        seen: 0,
        set: {
          exam: "yes",
          class: {
            uid: "u1",
            title: "x",
            titleKey: "x",
            start: "2026-10-20T13:00:00Z",
            end: null,
            location: null,
            calendarId: null,
            hadTwin: false,
            ...texts,
          },
        },
      })
      const answers = await resultsOf([
        task("p128", "a".repeat(128)),
        task("p129", "a".repeat(129)),
        mark("t2000", { title: "é".repeat(2000), location: "é".repeat(2000) }),
        mark("t2001", { title: "é".repeat(2001) }),
        mark("k2001", { titleKey: "é".repeat(2001) }),
        mark("l2001", { location: "é".repeat(2001) }),
        mark("uid", { uid: "é".repeat(257) }),
      ])

      const reasons = answers.map(({ refused: reasons }) => reasons?.[0].reason)
      expect(reasons).toEqual([
        undefined,
        "too_long",
        undefined,
        "too_long",
        "too_long",
        "too_long",
        "invalid",
      ])
    })

    it("of an id: 512 bytes", async () => {
      const [longest, tooLong] = ["é".repeat(256), `${"é".repeat(256)}a`]
      expect(
        await resultsOf([
          eventChange("longest", longest),
          eventChange("tooLong", tooLong),
        ]),
      ).toEqual([
        { id: "longest", status: "ok", version: 1 },
        refused("tooLong", "invalid"),
      ])
    })

    it("of one item: 64 kB, and the item keeps what it had", async () => {
      // Six bytes in JSON for one character.
      const heavy = (count: number) => "\u0001".repeat(count)
      await send([subject("one", "algebra", { rawTitle: heavy(2000) })])
      const before = await stored("algebra")
      expect(
        await resultsOf([
          subject("two", "algebra", { note: heavy(10_000) }),
          subject("three", "analysis", {
            rawTitle: heavy(2000),
            note: heavy(10_000),
          }),
          subject("four", "algebra", { note: "Salle 3" }),
        ]),
      ).toEqual([
        refused("two", "record_too_large"),
        refused("three", "record_too_large"),
        { id: "four", status: "ok", version: 2 },
      ])
      const after = await stored("algebra")
      expect(after.fields).toEqual({ ...before.fields, note: "Salle 3" })
    })

    it.each([
      ["10,000 live items", { liveRecords: 10_000, totalRecords: 10_000 }],
      ["50,000 items with the deleted ones", { totalRecords: 50_000 }],
      ["20 MB of texts", { storedBytes: 20 * MB }],
    ])(
      "of an account: with %s it refuses new items, never an edit or a deletion",
      async (_name, counters) => {
        await send([eventChange("one", "event"), eventChange("two", "other")])
        await setCounters(counters)

        const answer = await send([
          eventChange("new", "new"),
          { ...eventChange("edit", "event", { title: "Piscine" }), seen: 2 },
          deletion("delete", "event", 3),
        ])
        expect(answer.results).toEqual([
          refused("new", "account_full"),
          { id: "edit", status: "ok", version: 3 },
          { id: "delete", status: "ok", version: 4 },
        ])
      },
    )

    it.each([
      ["with a marker", { storedBytes: 20 * MB - 512 }, "deleted"],
      ["without room for one", { totalRecords: 49_999 }, "absent"],
    ])(
      "of an account: the task of a refused event goes with it, %s",
      async (_name, counters, event) => {
        await setCounters(counters)
        const description = "a".repeat(1000)
        const task = {
          id: "task",
          kind: "task",
          record: "task",
          at: now(),
          seen: 0,
          set: {
            text: "Rendre la clé",
            done: false,
            position: "a0",
            owner: { personalEvent: "event" },
          },
        }
        const { results, position } = await send([
          task,
          eventChange("event", "event", { description }),
          eventChange("other", "other"),
        ])
        expect(results.map(({ status }) => status)).toContain("refused")
        expect(results[0].status).toBe("ok")

        const answer = await send([deletion("delete", "event", position)])

        expect(answer.results).toEqual([
          { id: "delete", status: "ok", version: expect.any(Number) },
        ])
        const { records } = await send([])
        expect(records).toContainEqual({
          kind: "task",
          record: "task",
          version: expect.any(Number),
          deleted: true,
        })
        const marker = await manager.findOneBy(SyncRecord, {
          accountId: account.id,
          recordId: "event",
        })
        expect(marker ? "deleted" : "absent").toBe(event)
      },
    )

    it("of an account: above 40 MB, an edit may no longer add text", async () => {
      await send([eventChange("one", "event", { title: "Piscine" })])
      await setCounters({ storedBytes: EDITED_ACCOUNT_BYTES })

      const edit = (id: string, title: string) => ({
        ...eventChange(id, "event", { title }),
        seen: 1,
      })
      const answer = await send([
        edit("longer", "Piscine à 18 h"),
        edit("shorter", "Judo"),
        edit("as-before", "Piscine"),
        deletion("delete", "event", 3),
      ])

      expect(answer.results).toEqual([
        refused("longer", "account_full"),
        { id: "shorter", status: "ok", version: 2 },
        { id: "as-before", status: "ok", version: 3 },
        { id: "delete", status: "ok", version: 4 },
      ])
    })

    it("of an account: one item less leaves room for one", async () => {
      await send([eventChange("one", "event")])
      await setCounters({ liveRecords: 10_000, totalRecords: 10_000 })
      const answers = await resultsOf([
        deletion("delete", "event", 1),
        eventChange("two", "second"),
        eventChange("three", "third"),
      ])
      expect(answers.map(({ status }) => status)).toEqual([
        "ok",
        "ok",
        "refused",
      ])
    })

    it("of an account: at 50,000 items, no marker for an unknown id", async () => {
      await setCounters({ totalRecords: 50_000, version: 7 })
      const answer = await send([deletion("delete", "unknown")], 7)
      expect(answer).toMatchObject({
        results: [{ id: "delete", status: "ok", version: 7 }],
        records: [],
        position: 7,
      })
    })

    it("of the replaced changes: the last 500 are remembered", async () => {
      const replaces = Array.from({ length: 501 }, (_, index) => `old-${index}`)
      await send([{ ...eventChange("one", "event"), replaces }])
      const remembered = await manager.findBy(SyncAccepted, {
        accountId: account.id,
      })
      const ids = remembered.map(({ changeId }) => changeId)
      expect(ids).toHaveLength(501)
      expect(ids).not.toContain("old-0")
      expect(ids).toContain("old-1")
    })
  })

  describe("a change that another one replaced, sent by a copied phone", () => {
    const text = (id: string, ...replaces: string[]) => ({
      ...eventChange(id, "event", { title: id }),
      seen: 1,
      replaces,
    })
    const answersTo = async (...changes: object[]) => {
      const { results } = await send(changes, 1)
      return results.map(({ id, status }) => `${id} ${status}`)
    }
    beforeEach(() => send([eventChange("creation", "event")]))

    it("hears `older` while the item lives", async () => {
      expect(await answersTo(text("second", "first"))).toEqual(["second ok"])
      expect(await answersTo(text("first"))).toEqual(["first older"])
    })

    it("hears `gone` when the other one did, each time that it asks", async () => {
      await answersTo(deletion("delete", "event", 1))
      const third = text("third", "first", "second")
      expect(await answersTo(third)).toEqual(["third gone"])
      expect(await answersTo(third)).toEqual(["third gone"])
      for (const id of ["first", "second", "first"])
        expect(await answersTo(text(id))).toEqual([`${id} gone`])
    })

    it("keeps the first answer of an id that the server had already", async () => {
      await answersTo(text("second", "first"))
      await answersTo(deletion("delete", "event", 1))
      expect(await answersTo(text("fourth", "first", "third"))).toEqual([
        "fourth gone",
      ])
      expect(await answersTo(text("first"), text("third"))).toEqual([
        "first older",
        "third gone",
      ])
    })
  })

  it("remembers 5,000 ids for one request, and the other changes wait", async () => {
    const replacing = (id: string, count: number) => ({
      ...eventChange(id, id),
      replaces: Array.from({ length: count }, (_, index) => `${id}-${index}`),
    })
    // 500 ids each, so the first ten fill the request exactly.
    const changes = Array.from({ length: 11 }, (_, index) =>
      replacing(`change-${index}`, 499),
    )
    const remembered = () =>
      manager.countBy(SyncAccepted, { accountId: account.id })

    const first = await send(changes)

    expect(first.results).toHaveLength(10)
    expect(first).toMatchObject({ more: true, count: null, position: 10 })
    expect(await remembered()).toBe(CHANGE_IDS_PER_REQUEST)

    const second = await send(changes.slice(10), first.position)
    expect(second.results).toHaveLength(1)
    expect(second).toMatchObject({ more: false, count: 11, position: 11 })
  })

  describe("an answer above 1 MB", () => {
    /** 20 kB each. */
    const heavyEvents = (count: number, name = "event") =>
      Array.from({ length: count }, (_, index) =>
        eventChange(`${name}-${index}`, `${name}-${index}`, {
          description: "é".repeat(10_000),
        }),
      )

    /** As a device does: page after page, with what still waits for a result. */
    const syncAll = async (changes: { id: string }[], position: number) => {
      const answers: SyncAnswer[] = []
      let waiting = changes
      do {
        const answer = await send(waiting, position)
        expect(sizeOf(answer)).toBeLessThanOrEqual(MB)
        answers.push(answer)
        const done = new Set(answer.results.map(({ id }) => id))
        waiting = waiting.filter(({ id }) => !done.has(id))
        position = answer.position
      } while (answers[answers.length - 1].more && answers.length < 20)
      expect(waiting).toEqual([])
      return answers
    }

    const versionsOf = (answers: SyncAnswer[]) =>
      answers.flatMap(({ records }) => records.map(({ version }) => version))

    const fill = async (count: number) => {
      for (let start = 0; start < count; start += 30)
        await send(heavyEvents(30, `event-${start}`), start)
    }

    it("comes in pages, and the changes wait for the last one", async () => {
      await fill(120)
      await setCounters({ restores: [{ epoch: account.epoch, position: 4 }] })

      const answers = await syncAll([eventChange("mine", "mine")], 0)

      expect(answers.length).toBeGreaterThan(2)
      expect(versionsOf(answers)).toEqual(
        Array.from({ length: 121 }, (_, index) => index + 1),
      )
      const last = answers[answers.length - 1]
      expect(last.results).toHaveLength(1)
      expect(last).toMatchObject({ more: false, count: 121, position: 121 })
      for (const answer of answers.slice(0, -1))
        expect(answer).toMatchObject({ results: [], more: true, count: null })
      expect(answers.map(({ restores }) => restores?.length)).toEqual([
        1,
        ...answers.slice(1).map(() => undefined),
      ])
      // Full: another item would not have fitted.
      expect(sizeOf(answers[0])).toBeGreaterThan(MB - 21_000)
    })

    it("stops the results early, and applies the rest at the next request", async () => {
      await fill(90)
      // Typed long ago: each one loses, and its item comes back whole.
      const late = Array.from({ length: 90 }, (_, index) => {
        const start = Math.floor(index / 30) * 30
        return {
          ...eventChange(`late-${index}`, `event-${start}-${index % 30}`),
          at: "2020-01-01T00:00:00Z",
        }
      })
      const winning = eventChange("winning", "new")

      const answers = await syncAll([winning, ...late], 90)

      expect(answers.length).toBeGreaterThan(1)
      expect(answers[0]).toMatchObject({
        more: true,
        count: null,
        position: 91,
      })
      expect(answers[0].results[0]).toMatchObject({ status: "ok", version: 91 })
      const results = answers.flatMap(({ results }) => results)
      expect(results).toHaveLength(91)
      expect(results.filter(({ status }) => status === "older")).toHaveLength(
        90,
      )
      const state = await readState(dataSource, account.id, new Date())
      expect(state.account.version).toBe(91)
      expect(state.accepted).toHaveLength(90 + 91)
    })

    it("holds the many tasks that were moved to a deleted event, on several", async () => {
      const records = Array.from({ length: 300 }, (_, index) => `task-${index}`)
      const creations = records.map((record) => ({
        ...taskChange(`create-${record}`, record, {
          owner: { classId: "gone" },
          text: "é".repeat(2000),
          done: false,
          position: "V",
        }),
      }))
      await send([eventChange("one", "event"), ...creations.slice(0, 150)])
      await send(creations.slice(150), 151)
      const moves = records.map((record) => ({
        ...taskChange(`move-${record}`, record, {
          owner: { personalEvent: "event" },
        }),
        seen: 301,
      }))
      await syncAll(moves, 301)

      // It had seen every text, and none of the moves.
      const answers = await syncAll([deletion("delete", "event", 301)], 601)

      expect(answers.length).toBeGreaterThan(1)
      const markers = answers.flatMap((answer) => answer.records)
      expect(markers).toHaveLength(301)
      expect(markers.every((marker) => "discarded" in marker)).toBe(true)
      expect(markers[1]).toMatchObject({
        discardedVersions: { owner: 302, text: 2, done: 2, position: 2 },
      })
      expect(answers[answers.length - 1]).toMatchObject({ count: 0 })
      await readState(dataSource, account.id, new Date())
    })

    it("holds a deletion that is larger than a page, on several", async () => {
      const tasks = Array.from({ length: 300 }, (_, index) => ({
        id: `task-${index}`,
        kind: "task",
        record: `task-${String(index).padStart(3, "0")}`,
        at: now(),
        seen: 0,
        set: {
          owner: { personalEvent: "event" },
          text: "é".repeat(2000),
          done: false,
          position: "V",
        },
      }))
      await send([eventChange("one", "event"), ...tasks.slice(0, 150)])
      await send(tasks.slice(150), 151)

      // It had not seen these texts: each one comes back with its marker.
      const answers = await syncAll([deletion("delete", "event")], 301)

      expect(answers.length).toBeGreaterThan(1)
      expect(answers[0].results).toEqual([
        { id: "delete", status: "ok", version: 302 },
      ])
      expect(versionsOf(answers)).toEqual(
        Array.from({ length: 301 }, (_, index) => 302 + index),
      )
      const records = answers.flatMap((answer) => answer.records)
      expect(records.every((record) => "discarded" in record)).toBe(true)
      const versions = versionsIn(records)
      expect(versions.event).toEqual({ title: 1, color: 1, time: 1 })
      expect(versions["task-299"]).toEqual({
        owner: 301,
        text: 301,
        done: 301,
        position: 301,
      })
      // Full, with the versions counted: another task would not have fitted.
      expect(sizeOf(answers[0])).toBeGreaterThan(MB - 4_500)
      expect(answers[answers.length - 1]).toMatchObject({ count: 0 })
      await readState(dataSource, account.id, new Date())
    })
  })

  describe("says which version each value of a deleted item had", () => {
    /** The title is written at 2, the task at 3, and what it says of `done` at 4. */
    beforeEach(async () => {
      const task = {
        owner: { personalEvent: "event" },
        text: "Apporter la carte",
        done: false,
        position: "V",
      }
      const title = { ...eventChange("two", "event"), set: { title: "Radio" } }
      await send([
        eventChange("one", "event"),
        title,
        taskChange("three", "task", task),
        taskChange("four", "task", { done: true }),
      ])
    })
    const VERSIONS = {
      event: { title: 2, color: 1, time: 1 },
      task: { owner: 3, text: 3, done: 4, position: 3 },
    }

    it("for an event and its task, when a text was not seen", async () => {
      const { records } = await send([deletion("delete", "event", 1)], 4)

      expect(versionsIn(records)).toEqual(VERSIONS)
      // Another device reads the same later.
      expect(versionsIn((await send([], 4)).records)).toEqual(VERSIONS)
    })

    it("and nothing when the device had seen them all", async () => {
      const { records } = await send([deletion("delete", "event", 4)], 4)

      expect(records).toHaveLength(2)
      for (const record of records) {
        expect(record).not.toHaveProperty("discarded")
        expect(record).not.toHaveProperty("discardedVersions")
      }
    })

    it("and leaves out a field whose version is not on the row", async () => {
      await send([deletion("delete", "event", 1)], 4)
      const { fieldVersions } = await stored("event")
      const { title, color } = fieldVersions
      await manager.update(
        SyncRecord,
        { accountId: account.id, recordId: "event" },
        { fieldVersions: { title, color } },
      )

      const { records } = await send([], 4)

      expect(versionsIn(records).event).toEqual({ title: 2, color: 1 })
    })

    it("until the texts are erased, 30 days later", async () => {
      await send([deletion("delete", "event", 1)], 4)
      await cleanup.run(addDays(new Date(), 31))

      const { records } = await send([], 4)

      const deleted = true
      expect(records).toEqual([
        { kind: "personalEvent", record: "event", version: 5, deleted },
        { kind: "task", record: "task", version: 6, deleted },
      ])
    })
  })

  describe("deletes an event to which a task was moved", () => {
    const move = (id: string, seen = 3) => ({
      ...taskChange(id, "task", { owner: { personalEvent: "there" } }),
      seen,
    })
    const typed = {
      ...taskChange("typed", "task", { text: "Rendre les deux clés" }),
      seen: 3,
    }
    const removal = deletion("delete", "there", 3)

    /** Both devices have the task on the first event, at position 3. */
    beforeEach(() =>
      send([
        eventChange("one", "here"),
        eventChange("two", "there"),
        taskChange("three", "task", {
          owner: { personalEvent: "here" },
          text: "Rendre la clé",
          done: false,
          position: "V",
        }),
      ]),
    )

    const discardedOf = async (record: string) => {
      const { deletedAt, discarded } = await stored(record)
      expect(deletedAt).not.toBeNull()
      return discarded
    }

    it.each([
      ["the task as it was", [removal], "Rendre la clé"],
      ["with what it typed itself", [typed, removal], "Rendre les deux clés"],
    ])(
      "and gives both back when the device had not seen the move: %s",
      async (_name, changes, text) => {
        await send([move("move")])

        const { results, records } = await send(changes, 3)

        expect(results.map(({ status }) => status)).not.toContain("refused")
        const owner = { personalEvent: "there" }
        expect(records).toEqual([
          expect.objectContaining({ record: "there", deleted: true }),
          expect.objectContaining({ record: "task", deleted: true }),
        ])
        expect(await discardedOf("task")).toMatchObject({ text, owner })
        expect(await discardedOf("there")).toMatchObject({ title: "Dentiste" })
      },
    )

    it.each([
      [
        "it had seen the move",
        [[move("move")], [deletion("delete", "there", 4)]],
      ],
      ["it moved the task in the same message", [[move("own"), removal]]],
      [
        "it moved the task, and never heard the answer",
        [[move("own")], [{ ...removal, replaces: ["own"] }]],
      ],
    ])("and gives nothing back when %s", async (_name, messages) => {
      for (const changes of messages) await send(changes, 3)

      expect(await discardedOf("task")).toBeNull()
      expect(await discardedOf("there")).toBeNull()
    })

    it("and gives nothing back for a task deleted by its own id", async () => {
      await send([move("move")])
      await send([{ ...deletion("delete", "task", 3), kind: "task" }], 3)

      expect(await discardedOf("task")).toBeNull()
      expect((await stored("there")).deletedAt).toBeNull()
    })

    it("in a full account too, whose sizes stay right", async () => {
      await send([move("move")])
      await setCounters({ liveRecords: 10_000, totalRecords: 50_000 })

      const { results } = await send([removal], 3)

      expect(results).toEqual([{ id: "delete", status: "ok", version: 5 }])
      expect(await discardedOf("task")).not.toBeNull()
      const after = await manager.findOneByOrFail(Account, { id: account.id })
      expect(after).toMatchObject({ liveRecords: 9_998, totalRecords: 50_000 })
      const size = (items: SyncRecord[]) =>
        items.reduce((sum, item) => sum + storedSizeOf(item), 0)
      const items = await manager.findBy(SyncRecord, { accountId: account.id })
      expect(after.storedBytes).toBe(size(items))
    })

    it("and the texts are gone 30 days later", async () => {
      await send([move("move")])
      await send([removal], 3)

      await cleanup.run(addDays(new Date(), 29))
      expect(await discardedOf("task")).not.toBeNull()
      await cleanup.run(addDays(new Date(), 31))

      expect(await discardedOf("task")).toBeNull()
      expect(await discardedOf("there")).toBeNull()
    })
  })

  describe("deletes an event that names the tasks its screen showed", () => {
    const task = (record: string) =>
      taskChange(`add-${record}`, record, {
        owner: { personalEvent: "here" },
        text: `Rendre la clé ${record}`,
        done: false,
        position: "V",
      })
    const removal = (more: object = {}) => ({
      ...deletion("delete", "here", 3),
      ...more,
    })
    const isOfferedBack = async () => {
      const items = await Promise.all(["here", "one", "two"].map(stored))
      expect(items.every(({ deletedAt }) => deletedAt !== null)).toBe(true)
      const kept = items.filter(({ discarded }) => discarded !== null)
      // The event and its tasks come back together, or nothing does.
      expect([0, 3]).toContain(kept.length)
      return kept.length > 0
    }
    const ids = (count: number) =>
      Array.from({ length: count }, (_, n) => `other-${n}`)

    /** The event with its two tasks: the device has read everything, at position 3. */
    beforeEach(() =>
      send([eventChange("event", "here"), task("one"), task("two")]),
    )

    it.each<[string, unknown, boolean]>([
      ["both tasks", ["one", "two"], false],
      ["both, and one that is not there", ["two", "gone", "one"], false],
      ["one of the two", ["one"], true],
      ["none", [], true],
      ["no list", undefined, false],
      ["null", null, false],
      ["a text", "one", false],
      ["an object", { 0: "one" }, false],
      ["what no task is called", [null, 7, ["one"], { one: true }], true],
      [
        "499 others before one of them, and the other after",
        [...ids(498), "one", "two"],
        false,
      ],
      ["500 others before one of them", ["one", ...ids(499), "two"], true],
    ])("and gives back what it did not name: %s", async (_, tasks, isBack) => {
      const { results } = await send([removal({ tasks })], 3)

      expect(results).toEqual([{ id: "delete", status: "ok", version: 4 }])
      expect(await isOfferedBack()).toBe(isBack)
    })

    it("and still gives back an unseen text of a task that it named", async () => {
      await send([taskChange("typed", "two", { text: "Rendre les deux clés" })])

      await send([removal({ tasks: ["one", "two"] })], 3)

      expect(await isOfferedBack()).toBe(true)
      expect((await stored("two")).discarded).toMatchObject({
        text: "Rendre les deux clés",
      })
    })

    it("and counts no task that is on another event, or deleted before", async () => {
      await send([
        eventChange("other", "there"),
        {
          ...taskChange("move", "one", { owner: { personalEvent: "there" } }),
          seen: 3,
        },
        { ...deletion("gone", "two", 3), kind: "task" },
      ])

      await send([{ ...removal({ tasks: [] }), seen: 6 }], 6)

      expect((await stored("here")).discarded).toBeNull()
      expect((await stored("one")).deletedAt).toBeNull()
    })

    it("and answers the same when the deletion is repeated", async () => {
      await send([removal({ tasks: ["one"] })], 3)

      const { results } = await send([removal({ tasks: [] })], 3)

      expect(results).toEqual([{ id: "delete", status: "ok", version: 4 }])
    })

    it("and reads no such list on any other change", async () => {
      const { results } = await send(
        [
          { ...deletion("delete", "one", 3), kind: "task", tasks: [] },
          { ...eventChange("title", "here"), seen: 3, tasks: [] },
          { ...task("two"), id: "edit", seen: 3, tasks: "two" },
        ],
        3,
      )

      expect(results.map(({ status }) => status)).toEqual(["ok", "ok", "ok"])
      expect((await stored("one")).discarded).toBeNull()
      expect((await stored("here")).deletedAt).toBeNull()
    })
  })

  describe("deletes a task only because its event was deleted", () => {
    const hour = 3_600_000
    const at = (hours: number) =>
      new Date(Date.now() + hours * hour).toISOString()
    const inClass = {
      class: {
        uid: "Cours-1",
        title: "Algèbre",
        titleKey: "algèbre",
        start: "2026-10-05T06:00:00Z",
        end: "2026-10-05T08:00:00Z",
        location: null,
        calendarId: "calendar",
        hadTwin: false,
      },
    }
    /** The device moved the task two hours ago, and the account did not hear of it. */
    const removal = (more: object = {}) => ({
      ...deletion("delete", "task", 3),
      kind: "task",
      at: at(-2),
      withEvent: true,
      ...more,
    })
    const moveTo = (owner: object, more: object = {}) => ({
      ...taskChange("later", "task", { owner }),
      at: at(-1),
      seen: 3,
      ...more,
    })
    const there = { personalEvent: "there" }
    const older = [{ id: "delete", status: "older", version: 4 }]
    const deleted = [{ id: "delete", status: "ok", version: 5 }]
    const isLive = async () => (await stored("task")).deletedAt === null

    /** The task is on the first event, at position 3. */
    beforeEach(() =>
      send([
        eventChange("one", "here"),
        eventChange("two", "there"),
        {
          ...taskChange("three", "task", {
            owner: { personalEvent: "here" },
            text: "Rendre la clé",
            done: false,
            position: "V",
          }),
          at: at(-5),
        },
      ]),
    )

    it.each([
      ["another event", there],
      ["the same event again", { personalEvent: "here" }],
      ["a class", inClass],
    ])("and keeps it on %s, where it was moved later", async (_name, owner) => {
      await send([moveTo(owner)], 3)

      const { results, records } = await send([removal()], 3)

      expect(results).toEqual(older)
      expect(records).toEqual([
        expect.objectContaining({
          record: "task",
          version: 4,
          fields: expect.objectContaining({ owner }) as object,
        }),
      ])
      expect(await stored("task")).toMatchObject({
        deletedAt: null,
        discarded: null,
      })
    })

    it("and keeps it for a move that was given back without a time", async () => {
      await send([moveTo(there, { at: at(-30) })], 3)

      const { results } = await send([removal({ at: null })], 3)

      expect(results).toEqual(older)
    })

    it.each([
      ["was moved earlier", [{ at: at(-3) }, {}]],
      ["was moved later, and the device had seen it", [{}, { seen: 4 }]],
      ["was deleted by itself", [{}, { withEvent: undefined }]],
      ["has another word for it", [{}, { withEvent: "yes" }]],
    ])("and deletes it when it %s", async (_name, [moved, removed]) => {
      await send([moveTo(there, moved)], 3)

      const { results } = await send([removal(removed)], 3)

      expect(results).toEqual(deleted)
      expect(await isLive()).toBe(false)
    })

    it("and deletes it when only its text was changed later, which is given back", async () => {
      const text = "Rendre les deux clés"
      await send([{ ...moveTo(there), set: { text } }], 3)

      const { results, records } = await send([removal()], 3)

      expect(results).toEqual(deleted)
      expect(records).toMatchObject([{ deleted: true, discarded: { text } }])
    })

    it("and answers the same when the deletion is repeated", async () => {
      await send([moveTo(there)], 3)
      await send([removal()], 3)
      // Still the first result, also when the task moved once more since.
      await send([moveTo(inClass, { id: "again", at: at(0), seen: 4 })], 4)

      const { results } = await send([removal()], 3)

      expect(results).toEqual(older)
      expect(await isLive()).toBe(true)
    })

    it("and takes nothing of what the deletion replaced from a copied phone", async () => {
      const typed = {
        ...taskChange("typed", "task", { text: "Rendre les deux clés" }),
        seen: 3,
      }
      await send([moveTo(there)], 3)
      await send([removal({ replaces: ["typed"] })], 3)

      const { results } = await send([typed], 3)

      expect(results).toEqual([{ id: "typed", status: "gone", version: 4 }])
      expect((await stored("task")).fields).toMatchObject({
        text: "Rendre la clé",
        owner: there,
      })
    })

    it("and says nothing of the kind on any other change", async () => {
      const title = { title: "Orthodontiste" }
      await send([
        { ...eventChange("title", "here"), set: title, seen: 3 },
        { ...eventChange("other", "there"), set: title, seen: 3 },
      ])

      const { results } = await send(
        [
          moveTo(there, { withEvent: true }),
          { ...deletion("event", "here", 3), at: at(-2), withEvent: true },
        ],
        3,
      )

      expect(results).toEqual([
        { id: "later", status: "ok", version: 6 },
        { id: "event", status: "ok", version: 7 },
      ])
    })
  })

  describe("moves a task to an event already deleted", () => {
    const owner = { personalEvent: "there" }
    const move = (set: object = {}, more: object = {}) => ({
      ...taskChange("move", "task", { owner, ...set }),
      seen: 3,
      ...more,
    })

    /** The task is on the first event, and the second is deleted: position 4. */
    beforeEach(async () => {
      await send([
        eventChange("one", "here"),
        eventChange("two", "there"),
        taskChange("three", "task", {
          owner: { personalEvent: "here" },
          text: "Rendre la clé",
          done: false,
          position: "V",
        }),
      ])
      await send([deletion("delete", "there", 3)], 3)
    })

    it.each([
      ["typed", {}],
      ["sent again after a restore, without a time", { at: null }],
    ])("and gives the whole task back: %s", async (_name, more) => {
      const { results } = await send([move({}, more)], 4)

      expect(results).toEqual([{ id: "move", status: "gone", version: 5 }])
      const { deletedAt, discarded } = await stored("task")
      expect(deletedAt).not.toBeNull()
      const text = "Rendre la clé"
      expect(discarded).toMatchObject({ owner, text, position: "V" })
      // The row keeps the owner before the move, with its time, for support.
      const { fields, fieldVersions } = await stored("task")
      expect(fields).toMatchObject({ owner: { personalEvent: "here" } })
      const { version, typed } = fieldVersions.owner
      expect({ version, typed }).toEqual({
        version: 5,
        typed: fieldVersions.text.typed,
      })
      // A device that never heard of the move reads the text with the deletion.
      const { records } = await send([], 4)
      expect(records).toEqual([
        expect.objectContaining({ record: "task", deleted: true, discarded }),
      ])
      expect(versionsIn(records)).toEqual({
        task: { owner: 5, text: 3, done: 3, position: 3 },
      })
    })

    it("with a new text, whose version is the one of the marker", async () => {
      const text = "Rendre les clés"
      const { records } = await send([move({ text })], 4)

      expect(records).toMatchObject([
        { record: "task", version: 5, discarded: { owner, text } },
      ])
      expect(versionsIn(records)).toEqual({
        task: { owner: 5, text: 5, done: 3, position: 3 },
      })
    })

    it.each([
      ["typed before the other one", { at: "2026-01-01T00:00:00Z" }],
      ["without a time", { at: null }],
    ])("and the task stays when a newer move wins: %s", async (_name, more) => {
      const kept = { personalEvent: "here" }
      const newer = taskChange("newer", "task", { owner: kept })
      await send([{ ...newer, seen: 3 }], 4)

      const { results } = await send([move({ done: true }, more)], 4)

      // The new value of `done` is not newer than anything: it is written as before.
      expect(results).toEqual([
        { id: "move", status: "ok", version: 6, older: ["owner"] },
      ])
      const { deletedAt, fields } = await stored("task")
      expect(deletedAt).toBeNull()
      expect(fields).toMatchObject({ owner: kept, done: true })
    })

    it("and keeps out of the text what loses or is refused", async () => {
      const newer = taskChange("newer", "task", { text: "Rendre les clés" })
      await send([{ ...newer, seen: 3 }], 4)

      const { results, records } = await send(
        [
          move(
            { text: "Rendre une clé", position: "" },
            { at: "2026-01-01T00:00:00Z" },
          ),
        ],
        4,
      )

      expect(results).toEqual([{ id: "move", status: "gone", version: 6 }])
      expect((await stored("task")).discarded).toMatchObject({
        owner,
        text: "Rendre les clés",
        position: "V",
      })
      expect(versionsIn(records)).toEqual({
        task: { owner: 6, text: 5, done: 3, position: 3 },
      })
    })

    it("and the task stays when the account never had the event", async () => {
      const unknown = { personalEvent: "unknown" }
      const { results } = await send([move({ owner: unknown })], 4)

      expect(results).toEqual([{ id: "move", status: "ok", version: 5 }])
      const { deletedAt, fields } = await stored("task")
      expect(deletedAt).toBeNull()
      expect(fields).toMatchObject({ owner: unknown })
    })

    it("in a full account too, whose sizes stay right", async () => {
      await setCounters({ liveRecords: 10_000, totalRecords: 50_000 })

      const { results } = await send([move()], 4)

      expect(results).toEqual([{ id: "move", status: "gone", version: 5 }])
      const after = await manager.findOneByOrFail(Account, { id: account.id })
      expect(after).toMatchObject({ liveRecords: 9_999, totalRecords: 50_000 })
      const items = await manager.findBy(SyncRecord, { accountId: account.id })
      const size = items.reduce((sum, item) => sum + storedSizeOf(item), 0)
      expect(after.storedBytes).toBe(size)
    })

    it("and the text is gone 30 days later", async () => {
      await send([move()], 4)

      await cleanup.run(addDays(new Date(), 29))
      expect((await stored("task")).discarded).not.toBeNull()
      await cleanup.run(addDays(new Date(), 31))
      expect((await stored("task")).discarded).toBeNull()
    })
  })

  it("counts a full download only when the server sees one", async () => {
    const record = jest.spyOn(metrics, "record")
    await send([eventChange("one", "event")])
    await send([], 1)
    await send([])
    await send([], 9)
    await send([])

    expect(record.mock.calls.map(([, , reason]) => reason)).toEqual([
      // A new account is not a download.
      undefined,
      undefined,
      "from_start",
      "position_ahead",
      "other_epoch",
    ])
  })

  describe("with a preloaded account from a route guard", () => {
    it("skips findAccount on a warm no-op poll and returns the exact answer", async () => {
      await send([eventChange("one", "event")])
      const preloaded = await manager.findOneByOrFail(Account, {
        id: account.id,
      })
      const store = (
        service as unknown as {
          store: { findAccount: (...args: unknown[]) => unknown }
        }
      ).store
      const findAccount = jest.spyOn(store, "findAccount")

      const answer = await service.sync(
        ALICE,
        requestOf(account, [], 1),
        new Date(),
        preloaded,
      )

      expect(findAccount).not.toHaveBeenCalled()
      expect(answer).toEqual({
        epoch: account.epoch,
        restart: false,
        restores: null,
        results: [],
        records: [],
        position: 1,
        more: false,
        count: 1,
      })
    })

    it("falls back to checkAccount and whyRefused when preloaded account is blocked, mismatched, or stale epoch", async () => {
      const preloaded = await manager.findOneByOrFail(Account, {
        id: account.id,
      })

      // Blocked preloaded account falls through to exact SYNC_PAUSED refusal.
      await setCounters({ blockedAt: new Date() })
      const blockedPreloaded = Object.assign(new Account(), preloaded, {
        blockedAt: new Date(),
      })
      await expect(
        service.sync(ALICE, requestOf(account), new Date(), blockedPreloaded),
      ).rejects.toMatchObject({ code: "SYNC_PAUSED" })

      // Clear block and verify epoch mismatch falls through cleanly to restart.
      await setCounters({ blockedAt: null })
      const otherEpochAnswer = await service.sync(
        ALICE,
        requestOf(
          { ...account, epoch: "0d52a1f3-0000-4000-8000-000000000099" },
          [],
          0,
        ),
        new Date(),
        preloaded,
      )
      expect(otherEpochAnswer).toMatchObject({
        restart: true,
        epoch: account.epoch,
      })

      // Mismatched account id falls through to whyRefused.
      await expect(
        service.sync(
          ALICE,
          requestOf({
            ...account,
            id: "0d52a1f3-0000-4000-8000-000000000001",
          }),
          new Date(),
          preloaded,
        ),
      ).rejects.toMatchObject({ code: "ACCOUNT_NOT_STARTED" })
    })
  })
})
