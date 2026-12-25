import { describe, expect, it } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  AccountAnswer,
  LocalRecord,
  NetworkAnswer,
  PageAnswer,
  Snapshot,
  SyncMemory,
  SyncOperation,
} from "../../../src/sync/contract"
import { createSyncClient, queueEdit } from "../../../src/sync/engine"
import { createMemoryStorage } from "../../../src/sync/testing"
import {
  EPOCH_A,
  EPOCH_B,
  event,
  iso,
  live,
  MEMORY,
  NOW,
  ok,
  OFFLINE,
  page,
  SERVER,
} from "./device"

// One storage and two clients: somebody signs in in a tab while another tab is
// still joining for somebody else. The data of a person never enters the account
// of the next one, and never reaches their screen (design.md, "Identity").

const accountOf = (name: string) =>
  `10000000-0000-4000-8000-0000000000${name}${name}`
const personOf = (name: string) => name.repeat(32)
const epochOf = (name: string) => (name === "a" ? EPOCH_A : EPOCH_B)
const memoryOf = (
  name: string,
  more: Partial<SyncMemory> = {},
): SyncMemory => ({
  ...MEMORY,
  account: accountOf(name),
  person: personOf(name),
  epoch: epochOf(name),
  position: 1,
  ...more,
})
const identityOf = (name: string) =>
  ({ person: personOf(name), method: "email", address: null }) as const
const secretOf = (name: string): LocalRecord =>
  event({ title: `Secret of ${name}` }, `ev-${name}`)

type Reply = NetworkAnswer<PageAnswer>
type Tab = {
  readonly status?: "open" | "none"
  /** What the account holds. */
  readonly items?: readonly LocalRecord[]
  /** The first pages, before the one with all the items. */
  readonly pages?: readonly (() => Promise<Reply> | Reply)[]
  readonly beforeMatch?: () => Promise<unknown>
}

const pageOf = (
  name: string,
  items: readonly LocalRecord[],
  more: Partial<PageAnswer> = {},
): Reply =>
  ok(
    page({
      epoch: epochOf(name),
      restores: [],
      records: items.map((item) => live(item, 1)),
      position: 1,
      count: items.length,
      ...more,
    }) as PageAnswer,
  )

/** A request waits here until the test lets it go on. */
function createDoor() {
  let open = () => {}
  let arrive = () => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve
  })
  const pass = async () => {
    arrive()
    await opened
  }
  return { arrived, open: () => open(), pass }
}

async function openBrowser(...stored: readonly SyncOperation[]) {
  let ids = 0
  const newId = () =>
    `50000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`
  const storage = createMemoryStorage({
    keeps: "device",
    queueEdit,
    newId,
    now: () => iso(NOW),
  })
  const read = (): Promise<Snapshot> => storage.read("all")
  const write = async (...operations: readonly SyncOperation[]) =>
    storage.apply(operations, (await read()).revision)
  await write(...stored)
  const started: string[] = []
  const requests: string[] = []

  const openTab = (
    name: string,
    { status = "open", items = [], pages = [], beforeMatch }: Tab = {},
  ) => {
    const left = [...pages]
    const person = personOf(name)
    const open: AccountAnswer = {
      person,
      status: "open",
      account: { id: accountOf(name), createdAt: "2026-09-01T08:00:00Z" },
    }
    const none: AccountAnswer = { person, status: "none", account: null }
    return createSyncClient({
      storage,
      compare,
      server: SERVER,
      whenDeleted: "removeData",
      platform: { now: () => NOW, newId, random: () => 0.5 },
      network: {
        sync: async () => {
          requests.push(name)
          if (requests.length > 20) throw new Error("It never ends")
          return (await left.shift()?.()) ?? pageOf(name, items)
        },
        readAccount: () => {
          const isOpen = status === "open" || started.includes(name)
          return Promise.resolve(ok(isOpen ? open : none))
        },
        startAccount: () => {
          started.push(name)
          return Promise.resolve(ok(open))
        },
        matchCalendars: async () => {
          await beforeMatch?.()
          return ok({ matches: [] })
        },
      },
    })
  }
  /** What the student sees, and what may leave the device. */
  const holds = async () => {
    const { memory, records, queue, download } = await read()
    return {
      person: memory?.person ?? null,
      titles: records.map(({ fields }) => fields.title),
      queue: queue.map(({ record }) => record),
      download: download?.account ?? null,
    }
  }
  return { openTab, read, write, holds, started, requests }
}

const STOPPED = { step: "failed", reason: "otherAccount" }
const keptBy = (
  name: string,
  ...items: readonly LocalRecord[]
): SyncOperation[] => [
  { do: "remember", memory: memoryOf(name, { status: "kept" }) },
  ...items.map((item) => ({ do: "put", ...item }) as const),
]
const OLD = event({}, "ev-old")
const CALENDAR: LocalRecord = {
  kind: "calendar",
  record: "calendar",
  fields: { name: "Timetable", color: "#112233", visible: true },
  calendar: {
    id: "one",
    token: "token",
    name: "",
    schoolName: null,
    schoolId: null,
    lastUpdatedAt: "2026-09-01T08:00:00Z",
    createdAt: "2026-09-01T08:00:00Z",
  },
}

describe("a tab that joins while somebody else joins in another tab", () => {
  it("writes nothing when its first page comes after the other joined", async () => {
    const browser = await openBrowser()
    const door = createDoor()
    const first = browser.openTab("a", {
      items: [secretOf("a")],
      pages: [
        async () => {
          await door.pass()
          return pageOf("a", [secretOf("a")])
        },
      ],
    })
    const joining = first.beginJoin(identityOf("a"))
    await door.arrived
    const other = browser.openTab("b")
    expect(await other.beginJoin(identityOf("b"))).toMatchObject({
      step: "done",
    })
    const before = await browser.read()
    door.open()
    expect(await joining).toEqual(STOPPED)
    expect(await browser.read()).toEqual(before)
  })

  it("adds nothing of the other person when its sheet is answered late", async () => {
    const browser = await openBrowser(...keptBy("c", OLD))
    const first = browser.openTab("a", { items: [secretOf("a")] })
    expect(await first.beginJoin(identityOf("a"))).toMatchObject({
      step: "ask",
    })
    const other = browser.openTab("b", { items: [secretOf("b")] })
    await other.beginJoin(identityOf("b"))
    await other.answerJoin("doNotAdd")
    // The sheet would say the same: one event, and no older copy.
    await browser.write({ do: "erase", parts: ["setAside"] })
    const before = await browser.read()
    expect(await first.answerJoin("add")).toEqual(STOPPED)
    expect(await browser.read()).toEqual(before)
    expect(await browser.holds()).toEqual({
      person: personOf("b"),
      titles: ["Secret of b"],
      queue: [],
      download: null,
    })
  })

  it("starts no account once the other joined", async () => {
    const browser = await openBrowser(...keptBy("c", OLD))
    const first = browser.openTab("a", { status: "none" })
    await first.beginJoin(identityOf("a"))
    const other = browser.openTab("b", { items: [secretOf("b")] })
    await other.beginJoin(identityOf("b"))
    await other.answerJoin("doNotAdd")
    await browser.write({ do: "erase", parts: ["setAside"] })
    const before = await browser.read()
    expect(await first.answerJoin("add")).toEqual(STOPPED)
    expect(browser.started).toEqual([])
    expect(await browser.read()).toEqual(before)
  })

  it("stops when the other joined while the calendars were asked", async () => {
    const browser = await openBrowser(...keptBy("c", CALENDAR))
    const other = browser.openTab("b", { items: [secretOf("b")] })
    let isAnswered = false
    const first = browser.openTab("a", {
      items: [secretOf("a")],
      beforeMatch: async () => {
        if (!isAnswered) return
        await other.beginJoin(identityOf("b"))
        await other.answerJoin("doNotAdd")
        // The other tab ends with nothing in its download, as it began.
        isAnswered = false
      },
    })
    await first.beginJoin(identityOf("a"))
    isAnswered = true
    expect(await first.answerJoin("add")).toEqual(STOPPED)
    expect(await browser.holds()).toEqual({
      person: personOf("b"),
      titles: ["Secret of b"],
      queue: [],
      download: null,
    })
  })

  it("stops when the other one holds its own pages, and asks no more", async () => {
    const browser = await openBrowser()
    const [door, otherDoor] = [createDoor(), createDoor()]
    const slow = (name: string, { pass }: typeof door) => [
      () => pageOf(name, [], { more: true, count: null }),
      async () => {
        await pass()
        return pageOf(name, [secretOf(name)], { position: 2 })
      },
    ]
    const first = browser.openTab("a", { pages: slow("a", door) })
    const joining = first.beginJoin(identityOf("a"))
    await door.arrived
    const other = browser.openTab("b", { pages: slow("b", otherDoor) })
    const joiningToo = other.beginJoin(identityOf("b"))
    await otherDoor.arrived
    door.open()
    expect(await joining).toEqual(STOPPED)
    // The pages of the other tab are still there, and it goes on.
    expect(await browser.holds()).toMatchObject({ download: accountOf("b") })
    otherDoor.open()
    expect(await joiningToo).toMatchObject({ step: "done" })
    expect(browser.requests).toEqual(["a", "a", "b", "b"])
    expect(await browser.holds()).toMatchObject({
      person: personOf("b"),
      titles: ["Secret of b"],
    })
  })
})

describe("a joining whose tab is not the only one", () => {
  it("leaves the pages of the other one when it is cancelled", async () => {
    const browser = await openBrowser(...keptBy("c", OLD))
    const first = browser.openTab("a", { items: [secretOf("a")] })
    await first.beginJoin(identityOf("a"))
    const other = browser.openTab("b", { items: [secretOf("b")] })
    expect(await other.beginJoin(identityOf("b"))).toMatchObject({
      step: "ask",
    })
    await first.cancelJoin()
    await first.cancelJoin()
    expect(await browser.holds()).toMatchObject({ download: accountOf("b") })
    await other.cancelJoin()
    expect(await browser.holds()).toMatchObject({ download: null })
  })

  it.each([
    ["add", "add"],
    ["add", "doNotAdd"],
    ["doNotAdd", "add"],
    ["doNotAdd", "doNotAdd"],
  ] as const)(
    "ends well for one student with two sheets: `%s`, then `%s`",
    async (choice, late) => {
      const browser = await openBrowser(...keptBy("c", OLD))
      const first = browser.openTab("a", { items: [secretOf("a")] })
      const other = browser.openTab("a", { items: [secretOf("a")] })
      await first.beginJoin(identityOf("a"))
      await other.beginJoin(identityOf("a"))
      expect(await other.answerJoin(choice)).toMatchObject({ step: "done" })
      const { titles } = await browser.holds()
      expect(await first.answerJoin(late)).toMatchObject({ step: "done" })
      expect(await browser.holds()).toMatchObject({
        person: personOf("a"),
        titles,
        download: null,
      })
      expect(browser.requests.length).toBeLessThanOrEqual(4)
    },
  )

  it("ends well when the other tab started the account of this student", async () => {
    const browser = await openBrowser(...keptBy("c", OLD))
    const first = browser.openTab("a", { status: "none" })
    const other = browser.openTab("a", { status: "none" })
    await first.beginJoin(identityOf("a"))
    await other.beginJoin(identityOf("a"))
    await other.answerJoin("add")
    expect(await first.answerJoin("add")).toMatchObject({ step: "done" })
    expect(await browser.holds()).toMatchObject({ queue: ["ev-old"] })
    expect(browser.started).toEqual(["a"])
  })
})

describe("what another tab did while this one was joining", () => {
  const ENDED: SyncMemory["stopped"] = {
    reason: "sessionEnded",
    since: iso(NOW),
  }
  /** The session of `c` ended on this device, and `a` signs in. */
  const before: SyncOperation[] = [
    { do: "remember", memory: memoryOf("c", { stopped: ENDED }) },
    { do: "put", ...OLD },
  ]
  const remember = (name: string, more?: Partial<SyncMemory>) =>
    [{ do: "remember", memory: memoryOf(name, more) }] satisfies SyncOperation[]
  const ERASED: SyncOperation[] = [
    { do: "erase", parts: ["records", "queue", "offers", "memory"] },
  ]
  const ROWS: readonly [
    string,
    readonly SyncOperation[],
    { readonly step: string },
  ][] = [
    ["joined the same account", remember("a"), { step: "done" }],
    ["joined another account", remember("b"), STOPPED],
    ["signed out and kept", remember("c", { status: "kept" }), STOPPED],
    ["signed out and erased", ERASED, STOPPED],
    ["learned of a deletion", remember("c", { status: "deleted" }), STOPPED],
    ["resumed the session", remember("c", { stopped: null }), STOPPED],
  ]

  it.each(ROWS)("during a page: it %s", async (_, meanwhile, expected) => {
    const browser = await openBrowser(...before)
    let left = await browser.read()
    const tab = browser.openTab("a", {
      items: [secretOf("a")],
      pages: [
        async () => {
          await browser.write(...meanwhile)
          left = await browser.read()
          return pageOf("a", [secretOf("a")])
        },
      ],
    })
    const step = await tab.beginJoin(identityOf("a"))
    expect(step).toMatchObject(expected)
    if (expected === STOPPED) expect(await browser.read()).toEqual(left)
    expect(browser.requests.length).toBeLessThanOrEqual(2)
  })

  it.each(ROWS)(
    "between the sheet and the answer: it %s",
    async (_, meanwhile, expected) => {
      const browser = await openBrowser(...before)
      const tab = browser.openTab("a", { items: [secretOf("a")] })
      expect(await tab.beginJoin(identityOf("a"))).toMatchObject({
        step: "ask",
      })
      await browser.write(...meanwhile)
      const left = await browser.read()
      expect(await tab.answerJoin("add")).toMatchObject(expected)
      if (expected === STOPPED) expect(await browser.read()).toEqual(left)
      expect(browser.requests.length).toBeLessThanOrEqual(2)
    },
  )
})

describe("a full download that comes after another tab left the account", () => {
  it.each<[string, SyncOperation[]]>([
    ["signed out", keptBy("a")],
    ["joined for somebody else", keptBy("b")],
  ])("keeps no page once that tab %s", async (_, meanwhile) => {
    const browser = await openBrowser(
      { do: "remember", memory: memoryOf("a", { format: 0 }) },
      { do: "put", ...secretOf("a") },
    )
    const tab = browser.openTab("a", {
      pages: [
        async () => {
          await browser.write(...meanwhile)
          return pageOf("a", [secretOf("a")])
        },
        () => OFFLINE,
      ],
    })
    await tab.syncNow()
    expect((await browser.read()).download?.position ?? 0).toBe(0)
  })
})
