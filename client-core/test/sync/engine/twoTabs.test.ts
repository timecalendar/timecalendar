import { describe, expect, it } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  AccountAnswer,
  LocalRecord,
  NetworkAnswer,
  PageAnswer,
  Snapshot,
  SyncClient,
  SyncMemory,
  SyncOperation,
  SyncStorage,
} from "../../../src/sync/contract"
import { SYNC_FORMAT } from "../../../src/sync/contract"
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
  row,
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
  readonly beforeAccount?: () => Promise<unknown>
  readonly beforeMatch?: () => Promise<unknown>
  readonly isOffline?: () => boolean
  /** Who is signed in now, when that changes. */
  readonly getName?: () => string
  /** What this tab waits for around its reads, which are counted from 1. */
  readonly beforeRead?: (refs: unknown, rank: number) => Promise<void> | void
  readonly afterRead?: (refs: unknown, rank: number) => Promise<void> | void
  readonly afterWrite?: (operations: readonly SyncOperation[]) => void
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
    } as Partial<PageAnswer>) as PageAnswer,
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
  const memoryStorage = createMemoryStorage({
    keeps: "device",
    queueEdit,
    newId,
    now: () => iso(NOW),
  })
  let beforeHold: (() => Promise<void>) | undefined
  const storage: SyncStorage = {
    ...memoryStorage,
    apply: async (operations, revision) => {
      if (operations.some((one) => one.do === "hold")) await beforeHold?.()
      return memoryStorage.apply(operations, revision)
    },
  }
  /** The next pages are not written before this lets them. */
  const holdPages = (wait: () => Promise<void>) => {
    beforeHold = wait
  }
  const read = (): Promise<Snapshot> => storage.read("all")
  const write = async (...operations: readonly SyncOperation[]) =>
    storage.apply(operations, (await read()).revision)
  await write(...stored)
  const started: string[] = []
  const requests: string[] = []

  const openTab = (
    name: string,
    {
      status = "open",
      items = [],
      pages = [],
      beforeAccount,
      beforeMatch,
      isOffline,
      getName = () => name,
      beforeRead,
      afterRead,
      afterWrite,
    }: Tab = {},
  ) => {
    const left = [...pages]
    const getOpen = (): AccountAnswer => ({
      person: personOf(getName()),
      status: "open",
      account: { id: accountOf(getName()), createdAt: "2026-09-01T08:00:00Z" },
    })
    const getNone = (): AccountAnswer => ({
      person: personOf(getName()),
      status: "none",
      account: null,
    })
    let reads = 0
    return createSyncClient({
      storage: {
        ...storage,
        read: async (refs) => {
          const rank = ++reads
          await beforeRead?.(refs, rank)
          const snapshot = await storage.read(refs)
          await afterRead?.(refs, rank)
          return snapshot
        },
        apply: async (operations, revision) => {
          const result = await storage.apply(operations, revision)
          afterWrite?.(operations)
          return result
        },
      },
      compare,
      server: SERVER,
      format: SYNC_FORMAT,
      whenDeleted: "removeData",
      platform: { now: () => NOW, newId, random: () => 0.5 },
      network: {
        sync: async ({ account }) => {
          requests.push(name)
          if (requests.length > 20) throw new Error("It never ends")
          if (account !== accountOf(getName()))
            return { status: "error", code: "OTHER_ACCOUNT", retryAfter: null }
          return (await left.shift()?.()) ?? pageOf(getName(), items)
        },
        readAccount: async () => {
          if (isOffline?.()) return OFFLINE
          await beforeAccount?.()
          const isOpen = status === "open" || started.includes(name)
          return ok(isOpen ? getOpen() : getNone())
        },
        startAccount: () => {
          started.push(name)
          return Promise.resolve(ok(getOpen()))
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
  return { openTab, read, write, holds, holdPages, started, requests }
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

/** Of a download that is not over. */
const FIRST_PAGE: SyncOperation = {
  do: "hold",
  download: {
    account: accountOf("a"),
    epoch: epochOf("a"),
    position: 1,
    restores: [],
    count: null,
  },
  records: [live(event({ title: "Old page" }, "ev-page"), 1)],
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
      const { revision: _before, ...left } = await browser.read()
      expect(await tab.answerJoin("add")).toMatchObject(expected)
      // Its own pages go, and nothing else changes.
      if (expected === STOPPED)
        expect(await browser.read()).toMatchObject({ ...left, download: null })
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

const isShortRead = (refs: unknown) => Array.isArray(refs) && refs.length === 0

describe("a tab that wakes up after others signed in", () => {
  it("does not bring the pages of its account to the data of another one", async () => {
    const door = createDoor()
    const browser = await openBrowser(
      { do: "remember", memory: memoryOf("a") },
      {
        do: "hold",
        download: {
          account: accountOf("a"),
          epoch: epochOf("a"),
          position: 1,
          restores: [],
          count: 1,
        },
        records: [live(secretOf("a"), 1)],
      },
    )
    let isFirst = true
    const late = browser.openTab("a", {
      items: [secretOf("a")],
      beforeRead: async (refs) => {
        if (refs !== "all" || !isFirst) return
        isFirst = false
        await door.pass()
      },
    })
    const syncing = late.syncNow()
    await door.arrived
    const ofB = browser.openTab("b", { items: [secretOf("b")] })
    expect(await ofB.beginJoin(identityOf("b"))).toMatchObject({ step: "done" })
    // The same pages as before are there again, for a sheet nobody answered.
    const ofA = browser.openTab("a", { items: [secretOf("a")] })
    expect(await ofA.beginJoin(identityOf("a"))).toMatchObject({ step: "ask" })
    door.open()
    await syncing
    expect(await browser.holds()).toMatchObject({
      person: personOf("b"),
      titles: ["Secret of b"],
      queue: [],
    })
  })

  it("shows no calendar of the student who began to join meanwhile", async () => {
    const door = createDoor()
    let whole = 0
    const browser = await openBrowser(...keptBy("c", OLD))
    const tab = browser.openTab("a", {
      items: [secretOf("a")],
      // Between the device and its pages, which are two reads.
      afterRead: async (refs) => {
        if (refs === "all" && ++whole === 2) await door.pass()
      },
    })
    const joining = tab.beginJoin(identityOf("a"))
    await door.arrived
    const other = browser.openTab("b", { items: [CALENDAR] })
    expect(await other.beginJoin(identityOf("b"))).toMatchObject({
      step: "ask",
    })
    door.open()
    expect(await joining).toEqual(STOPPED)
    expect(await browser.holds()).toMatchObject({ download: accountOf("b") })
  })

  it("writes nothing once it is cancelled before its last look", async () => {
    const door = createDoor()
    let isAsked = false
    const browser = await openBrowser({ do: "put", ...CALENDAR })
    const tab = browser.openTab("a", {
      beforeMatch: () => {
        isAsked = true
        return Promise.resolve()
      },
      beforeRead: async (refs) => {
        if (!isAsked || !isShortRead(refs)) return
        isAsked = false
        await door.pass()
      },
    })
    const joining = tab.beginJoin(identityOf("a"))
    await door.arrived
    const cancelled = tab.cancelJoin()
    door.open()
    await cancelled
    expect(await joining).toMatchObject({ step: "failed" })
    expect(await browser.holds()).toMatchObject({
      person: null,
      download: null,
    })
  })

  it("lets the next joining end when the one before ends late", async () => {
    const door = createDoor()
    let name = "a"
    let isJoined = false
    const browser = await openBrowser()
    const tab = browser.openTab("a", {
      getName: () => name,
      items: [secretOf("a")],
      afterWrite: (operations) => {
        if (operations.some((one) => one.do === "remember")) isJoined = true
      },
      beforeRead: async (refs) => {
        if (!isJoined || !isShortRead(refs)) return
        isJoined = false
        await door.pass()
      },
    })
    const first = tab.beginJoin(identityOf("a"))
    await door.arrived
    name = "b"
    const second = tab.beginJoin(identityOf("b"))
    door.open()
    expect(await first).toMatchObject({ step: "done" })
    expect(tab.getState().status).toBe("joining")
    expect(await second).toMatchObject({ step: "done" })
    expect((await browser.holds()).person).toBe(personOf("b"))
  })
})

describe("a joining that is given up", () => {
  type Way = readonly [string, (tab: SyncClient) => Promise<unknown>]
  const ALONE: readonly Way[] = [
    ["cancelled", (tab) => tab.cancelJoin()],
    ["left by the end of its session", (tab) => tab.sessionEnded()],
    [
      // As the phone app does.
      "left by the end of its session, then cancelled",
      (tab) => Promise.all([tab.sessionEnded(), tab.cancelJoin()]),
    ],
    ["left by a deletion", (tab) => tab.accountDeleted()],
    ["left for another student", (tab) => tab.beginJoin(identityOf("b"))],
  ]
  const WAYS: readonly Way[] = [
    ...ALONE,
    ["left by signing out", (tab) => tab.signOut("keep")],
  ]
  const STARTS: readonly (readonly [string, readonly SyncOperation[]])[] = [
    ["nothing", []],
    ["what was typed without an account", [{ do: "put", ...OLD }]],
    ["what somebody else kept", keptBy("c", OLD)],
    [
      "the account of somebody else",
      [
        { do: "remember", memory: memoryOf("c") },
        { do: "put", ...OLD },
      ],
    ],
  ]
  const CASES = WAYS.flatMap(([way, leave]) =>
    STARTS.map(([start, stored]) => ({ way, start, leave, stored })),
  )

  async function openLea(stored: readonly SyncOperation[], more: Tab = {}) {
    const browser = await openBrowser(...stored)
    let isOffline = false
    const tab = browser.openTab("a", {
      items: [secretOf("a")],
      isOffline: () => isOffline,
      ...more,
    })
    /** Then no other joining can be what erases the pages. */
    const goOffline = () => {
      isOffline = true
    }
    const before = await browser.read()
    const checkLeft = async () => {
      const { download, records, memory } = await browser.read()
      expect(download).toBeNull()
      // A deleted account takes the data of its student with it.
      expect(records).toEqual(
        memory?.status === "deleted" ? [] : before.records,
      )
    }
    return { browser, tab, goOffline, checkLeft }
  }

  it.each(CASES)(
    "keeps no page while a request is out: $way, over $start",
    async ({ leave, stored }) => {
      const door = createDoor()
      const { browser, tab, goOffline, checkLeft } = await openLea(stored, {
        pages: [
          () => pageOf("a", [secretOf("a")], { more: true, count: null }),
          async () => {
            await door.pass()
            return pageOf("a", [secretOf("a")], { position: 2 })
          },
        ],
      })
      const joining = tab.beginJoin(identityOf("a"))
      await door.arrived
      expect(await browser.holds()).toMatchObject({ download: accountOf("a") })
      goOffline()
      const left = leave(tab)
      door.open()
      await Promise.all([left, joining])
      await checkLeft()
    },
  )

  it.each(CASES)(
    "keeps no page that is being written: $way, over $start",
    async ({ leave, stored }) => {
      const { browser, tab, goOffline, checkLeft } = await openLea(stored)
      const door = createDoor()
      browser.holdPages(door.pass)
      const joining = tab.beginJoin(identityOf("a"))
      await door.arrived
      goOffline()
      const left = leave(tab)
      door.open()
      await Promise.all([left, joining])
      await checkLeft()
    },
  )

  it.each(CASES.filter(({ start }) => start !== "nothing"))(
    "keeps no page once the sheet is there: $way, over $start",
    async ({ leave, stored }) => {
      const { tab, goOffline, checkLeft } = await openLea(stored)
      expect(await tab.beginJoin(identityOf("a"))).toMatchObject({
        step: "ask",
      })
      goOffline()
      await leave(tab)
      await checkLeft()
    },
  )

  it.each(ALONE.filter(([way]) => way !== "left by a deletion"))(
    "keeps the pages that another tab downloaded since: %s",
    async (_, leave) => {
      const { browser, tab, goOffline } = await openLea(keptBy("c", OLD))
      await tab.beginJoin(identityOf("a"))
      const other = browser.openTab("b", { items: [secretOf("b")] })
      await other.beginJoin(identityOf("b"))
      goOffline()
      await leave(tab)
      expect(await browser.holds()).toMatchObject({ download: accountOf("b") })
    },
  )

  it.each(ALONE.filter(([way]) => way !== "left by a deletion"))(
    "keeps the pages of the account that another tab uses since: %s",
    async (_, leave) => {
      const { browser, tab, goOffline } = await openLea([{ do: "put", ...OLD }])
      expect(await tab.beginJoin(identityOf("a"))).toMatchObject({
        step: "ask",
      })
      await browser.write(
        { do: "remember", memory: memoryOf("a") },
        { do: "erase", parts: ["download"] },
        FIRST_PAGE,
      )
      goOffline()
      await leave(tab)
      expect(await browser.holds()).toMatchObject({ download: accountOf("a") })
    },
  )

  const MOMENTS = ["account", "page", "write", "calendars", "sheet"] as const
  it.each(
    MOMENTS.flatMap((moment) =>
      WAYS.flatMap(([first, leave]) =>
        WAYS.map(([second, leaveAgain]) => ({
          moment,
          first,
          second,
          leave,
          leaveAgain,
        })),
      ),
    ),
  )(
    "keeps no page, at its $moment: $first, and at once $second",
    async ({ moment, leave, leaveAgain }) => {
      const door = createDoor()
      const waitAt = (one: (typeof MOMENTS)[number]) =>
        one === moment ? door.pass() : Promise.resolve()
      const { browser, tab, goOffline, checkLeft } = await openLea(
        [
          { do: "remember", memory: memoryOf("c") },
          { do: "put", ...CALENDAR },
        ],
        {
          beforeAccount: () => waitAt("account"),
          beforeMatch: () => waitAt("calendars"),
          pages: [
            async () => {
              await waitAt("page")
              return pageOf("a", [secretOf("a")])
            },
          ],
        },
      )
      browser.holdPages(() => waitAt("write"))
      const joining = tab.beginJoin(identityOf("a"))
      await (moment === "sheet" ? joining : door.arrived)
      goOffline()
      const left = [leave(tab), leaveAgain(tab)]
      door.open()
      await Promise.all([joining, ...left])
      await checkLeft()
      expect((await browser.read()).memory?.account).toBe(accountOf("c"))
    },
  )

  it("keeps no page when a sign-out asks again, with a list that is good", async () => {
    const { browser, tab } = await openLea([])
    const unsent = row({ record: "ev-old", action: "create" })
    await browser.write(...keptBy("c", OLD), { do: "queue", row: unsent })
    await tab.beginJoin(identityOf("a"))
    const step = await tab.signOut("remove", -1)
    if (step.step !== "ask") throw new Error("It did not ask")
    expect(await browser.read()).toMatchObject({
      download: null,
      records: [OLD],
      revision: step.list.revision,
    })
    expect(await tab.signOut("remove", step.list.revision)).toEqual({
      step: "done",
    })
  })

  it("keeps no page when another tab ended the old session meanwhile", async () => {
    const { browser, tab, checkLeft } = await openLea(keptBy("c", OLD))
    await tab.beginJoin(identityOf("a"))
    const memory = memoryOf("c", {
      status: "kept",
      stopped: { reason: "sessionEnded", since: iso(NOW) },
    })
    await browser.write({ do: "remember", memory })
    await tab.cancelJoin()
    await checkLeft()
  })

  it("erases its pages once, and not those of another tab for this student", async () => {
    const { browser, tab } = await openLea(keptBy("c", OLD))
    await tab.beginJoin(identityOf("a"))
    await tab.cancelJoin()
    const other = browser.openTab("a", { items: [secretOf("a")] })
    await other.beginJoin(identityOf("a"))
    await tab.sessionEnded()
    await tab.cancelJoin()
    expect(await browser.holds()).toMatchObject({ download: accountOf("a") })
  })
})

describe("a joining that begins while the session before is still ending", () => {
  const WAYS: readonly (readonly [
    string,
    (tab: SyncClient) => Promise<unknown>,
  ])[] = [
    ["its session ended", (tab) => tab.sessionEnded()],
    ["its account was deleted", (tab) => tab.accountDeleted()],
    ["its student signed out", (tab) => tab.signOut("keep")],
  ]
  it.each(
    WAYS.flatMap(([way, leave]) =>
      ["a", "b"].map((name) => ({ way, leave, name })),
    ),
  )("goes on for `$name` when $way", async ({ leave, name }) => {
    const browser = await openBrowser(
      { do: "remember", memory: memoryOf("a") },
      { do: "put", ...OLD },
    )
    const tab = browser.openTab(name, { items: [secretOf(name)] })
    await tab.start()
    const left = leave(tab)
    const step = await tab.beginJoin(identityOf(name))
    await left
    expect(step.step).not.toBe("failed")
    if (step.step === "ask") await tab.answerJoin("doNotAdd")
    expect(await browser.holds()).toMatchObject({
      person: personOf(name),
      download: null,
    })
    expect((await browser.read()).memory).toMatchObject({
      status: "on",
      stopped: null,
    })
  })
})

describe("a joining while the student types in another tab", () => {
  it("asks for the calendars once, and shows its question", async () => {
    const browser = await openBrowser({ do: "put", ...CALENDAR })
    let asked = 0
    const tab = browser.openTab("a", {
      items: [secretOf("a")],
      beforeMatch: async () => {
        asked += 1
        if (asked > 10) throw new Error("It never ends")
        await browser.write({
          do: "put",
          ...event({ title: `Typed ${asked}` }),
        })
      },
    })
    expect(await tab.beginJoin(identityOf("a"))).toMatchObject({
      step: "ask",
      sheet: { added: { personalEvents: 1 } },
    })
    expect(asked).toBe(1)
  })
})

describe("the news of a restore that was kept at a sign-out", () => {
  const NEWS: SyncOperation = {
    do: "hold",
    download: {
      account: accountOf("a"),
      epoch: EPOCH_B,
      position: 0,
      restores: [{ epoch: EPOCH_A, position: 1 }],
      count: null,
    },
    records: [],
  }
  it.each<
    [
      string,
      (tab: SyncClient, revision: Snapshot["revision"]) => Promise<unknown>,
    ]
  >([
    ["signs out", (tab, revision) => tab.signOut("remove", revision)],
    ["puts the copy back", (tab, revision) => tab.putBack(revision)],
  ])("is not written again by a start: %s", async (_, answer) => {
    const browser = await openBrowser(
      ...keptBy("a", OLD),
      { do: "setAside", savedAt: iso(NOW) },
      NEWS,
    )
    const tab = browser.openTab("a")
    const list = await tab.prepareSignOut()
    await browser.openTab("a").start()
    expect(await answer(tab, list.revision)).toEqual({ step: "done" })
  })
})

describe("the pages of an app that was killed while it joined", () => {
  const PAGES = FIRST_PAGE

  it.each(["a", "b"])("are replaced when `%s` joins next", async (name) => {
    const browser = await openBrowser(PAGES)
    const tab = browser.openTab(name, { items: [secretOf(name)] })
    await tab.start()
    expect(await tab.beginJoin(identityOf(name))).toMatchObject({
      step: "done",
    })
    expect(await browser.holds()).toMatchObject({
      person: personOf(name),
      titles: [`Secret of ${name}`],
      download: null,
    })
  })

  it.each<[string, readonly SyncOperation[]]>([
    ["nobody is signed in", []],
    ["its student signed out", keptBy("a", OLD)],
    [
      "another student is signed in",
      [{ do: "remember", memory: memoryOf("b") }],
    ],
  ])("go at the next start when %s", async (_, stored) => {
    const browser = await openBrowser(PAGES, ...stored)
    const before = await browser.read()
    await browser.openTab("b").start()
    const { download, records, memory } = await browser.read()
    expect(download).toBeNull()
    expect({ records, memory }).toEqual({
      records: before.records,
      memory: before.memory,
    })
  })

  it("stay when they are of the account in use, which goes on from there", async () => {
    const browser = await openBrowser(PAGES, {
      do: "remember",
      memory: memoryOf("a"),
    })
    await browser.openTab("a").start()
    expect(await browser.holds()).toMatchObject({ download: accountOf("a") })
  })

  it("only come again for a tab that is joining when another one opens", async () => {
    const browser = await openBrowser(...keptBy("c", OLD))
    const tab = browser.openTab("a", { items: [secretOf("a")] })
    expect(await tab.beginJoin(identityOf("a"))).toMatchObject({ step: "ask" })
    await browser.openTab("c").start()
    expect(await browser.holds()).toMatchObject({ download: null })
    expect(await tab.answerJoin("doNotAdd")).toMatchObject({ step: "done" })
    expect(await browser.holds()).toMatchObject({
      person: personOf("a"),
      titles: ["Secret of a"],
    })
  })

  it("are never shown nor sent when nobody joins", async () => {
    const browser = await openBrowser(PAGES)
    const tab = browser.openTab("a")
    await tab.start()
    await tab.syncNow()
    expect(tab.getState().status).toBe("signedOut")
    expect(await browser.holds()).toMatchObject({ person: null, titles: [] })
    expect(browser.requests).toEqual([])
  })
})
