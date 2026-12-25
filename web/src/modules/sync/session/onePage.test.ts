import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { DATABASE_NAME } from "../../calendar/store/localDatabase"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import { JOINED } from "../testing/memory"
import {
  emptyBrowser,
  engineOf,
  openTab,
  removeCookie,
  server,
  signInBrowser,
  sleepAt,
  type Step,
  type Tab,
  wakeTabs,
} from "../testing/tabs"
import { ACCOUNT_STORAGE_KEY, readSignedIn } from "./accountMarker"
import { endKept, readKept } from "./keptAccount"

// A page shows one calendar in its whole life. It decides when it opens, from
// two facts of this browser, and empties itself for good when they change.

const HOUR = 3_600_000
const opened: Tab[] = []
const open = async () => {
  const tab = await openTab()
  opened.push(tab)
  return tab
}
/** A page of a student who joined, with one note. */
const openJoined = async (person: string, keep = true) => {
  const tab = await open()
  await tab.signIn(person, keep)
  await tab.join()
  await tab.note("Algo", `Of ${person}`)
  return tab
}
const passTime = (ms: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms })
const refuse = (tab: Tab, when: (step: Step, name: string) => boolean) =>
  tab.onStep((step, name) => {
    if (when(step, name)) throw new Error("Refused")
  })
const isLocal = (step: Step, name: string) =>
  step === "open" && name === DATABASE_NAME
/** What a page shows, in one word. */
const shows = ({ state, student, workspace }: Tab) => {
  const { left, question } = state()
  if (left) return left.because
  if (question) return "question"
  return student() ?? (workspace().status === "ready" ? "local" : "nothing")
}
const becomes = (tab: Tab, shown: string) =>
  vi.waitFor(() => expect(shows(tab)).toBe(shown))

beforeEach(() => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  for (const tab of opened.splice(0)) {
    tab.onStep(null)
    await tab.close()
  }
  await emptyBrowser()
})

describe("what a page opens", () => {
  type Row = ["nothing" | "joined" | "not joined", string | null, string]
  const TABLE: Row[] = [
    ["nothing", null, "local"],
    ["nothing", "B", "B"],
    ["joined", null, "A"],
    ["joined", "A", "A"],
    ["joined", "B", "question"],
    ["not joined", null, "local"],
    ["not joined", "A", "A"],
    ["not joined", "B", "B"],
  ]
  const CASES = TABLE.flatMap((row) =>
    [true, false].map((keep) => [...row, keep] as const),
  )

  it.each(CASES)(
    "comes from two facts, without network: keeps %s, signed in: %s, shows %s, box ticked: %s",
    async (kept, person, shown, keep) => {
      const tab = await open()
      await tab.note("Algo", "Before")
      if (kept !== "nothing") await tab.signIn("A")
      if (kept === "joined") {
        await tab.joinWithoutAdding()
        await tab.note("Algo", "Of A")
      }
      removeCookie()
      if (person) signInBrowser(person, keep)
      server.isOnline = false
      await tab.reload()
      expect(shows(tab)).toBe(shown)
      const isKept = kept === "joined" && shown === "A"
      const isEmpty = shown === "question" || (shown === "B" && !keep)
      expect(await tab.notes()).toEqual(
        isKept ? ["Of A"] : isEmpty ? [] : ["Before"],
      )
    },
  )

  it("is decided again when somebody else signs in before it is shown", async () => {
    const [first, second] = [await open(), await open()]
    signInBrowser("A")
    const { asleep, wake } = sleepAt(first, isLocal)
    const slow = first.reload()
    await asleep
    await second.signIn("B", false)
    await second.join()
    await second.note("Algo", "Of B")
    wake()
    await slow
    expect([shows(first), shows(second)]).toEqual(["B", "B"])
    expect(await second.notes()).toEqual(["Of B"])
  })

  it.each([null, "A", "B"])(
    "is nothing when the browser cannot tell, signed in: %s",
    async (person) => {
      const tab = await openJoined("A")
      removeCookie()
      if (person) signInBrowser(person)
      refuse(tab, isLocal)
      await tab.reload()
      expect(shows(tab)).toBe("nothing")
      expect(tab.workspace()).toMatchObject({ status: "loading", subjects: {} })
      tab.onStep(null)
      await tab.reload()
      expect(shows(tab)).toBe(person === "B" ? "question" : "A")
    },
  )

  it("is opened once: nothing puts another calendar on the page", async () => {
    const tab = await openJoined("A", false)
    signInBrowser("B")
    await tab.focus()
    expect(shows(tab)).toBe("otherAccount")
    // What every action of the screens does first.
    expect(await tab.notes()).toEqual([])
    expect(await tab.note("Algo", "Late")).toBeNull()
    expect([shows(tab), tab.account()]).toEqual(["otherAccount", null])
  })
})

describe("a page that keeps nothing", () => {
  it.each([
    ["nobody", "signedOut", removeCookie],
    ["somebody else", "otherAccount", () => signInBrowser("B", false)],
  ])(
    "empties itself when it wakes and the browser names %s, also offline",
    async (_, because, change) => {
      const tab = await openJoined("A", false)
      server.isOnline = false
      change()
      wakeTabs()
      await becomes(tab, because)
      expect(tab.state().left).toMatchObject({ lost: 1, isCleaned: true })
      expect(await tab.notes()).toEqual([])
      expect(await tab.note("Algo", "Late")).toBeNull()
    },
  )

  it.each([
    [false, "sessionOver"],
    [true, "signedOut"],
  ])(
    "empties itself when our server says that the session is over, box ticked: %s",
    async (isLong, because) => {
      const tab = await open()
      // No room to keep it: it is in memory with the box ticked too.
      if (isLong)
        refuse(tab, (step, name) => step === "open" && name !== DATABASE_NAME)
      await tab.signIn("A", isLong)
      tab.onStep(null)
      await tab.join()
      await tab.note("Algo", "Of A")
      server.session = null
      expect(await tab.ask()).toBe("UNAUTHENTICATED")
      expect(shows(tab)).toBe(because)
      expect(tab.state().left?.lost).toBe(1)
      expect(readSignedIn()).toBeNull()
    },
  )

  it("is over 12 hours after it opened with the box unticked, offline and by its own clock", async () => {
    const tab = await openJoined("A", false)
    server.isOnline = false
    passTime(11 * HOUR)
    wakeTabs()
    expect(await tab.notes()).toEqual(["Of A"])
    passTime(HOUR)
    wakeTabs()
    await becomes(tab, "sessionOver")
    expect(tab.state().left?.lost).toBe(1)
    expect(readSignedIn()).toBeNull()
    await tab.press()
    expect(shows(tab)).toBe("local")
  })

  it("is over after 12 hours when nobody touches it", async () => {
    const wait = vi.spyOn(globalThis, "setTimeout")
    const tab = await openJoined("A", false)
    const [wakeUp] = wait.mock.calls.find(([, ms]) => ms === 12 * HOUR)!
    passTime(12 * HOUR)
    wakeUp()
    await becomes(tab, "sessionOver")
  })

  it("says that a text still offered is lost, when nothing else is left", async () => {
    const tab = await openJoined("A", false)
    await tab.keepOnlyAnOffer()
    removeCookie()
    wakeTabs()
    await becomes(tab, "signedOut")
    expect(tab.state().left?.lost).toBe(1)
  })

  it("is over when somebody else is asked about the account kept here", async () => {
    const inMemory = await openJoined("A", false)
    const kept = await open()
    await kept.signIn("A")
    await kept.join()
    const third = await open()
    await third.signIn("B")
    expect(shows(third)).toBe("question")
    wakeTabs()
    await becomes(inMemory, "otherAccount")
    await becomes(kept, "otherAccount")
    expect(inMemory.state().left?.lost).toBe(1)
  })

  it("takes a new lock, and goes on, when it loses its own by mistake", async () => {
    const [first, second] = [await openJoined("A", false), await open()]
    await second.join()
    const mine = async () =>
      ((await navigator.locks.query()).held ?? []).filter(({ name }) =>
        name!.includes(first.account()!.id),
      )
    const [{ name }] = (await mine()) as [{ name: string }]
    await navigator.locks.request(name, { steal: true }, () => {})
    await vi.waitFor(async () => expect(await mine()).toHaveLength(1))
    expect(await first.notes()).toEqual(["Of A"])
    expect((await second.account()!.readRest()).hasOtherTabs).toBe(true)
  })

  it("sees who signs in while it takes a new lock", async () => {
    const tab = await openJoined("A", false)
    const { held = [] } = await navigator.locks.query()
    const { name } = held.find((lock) =>
      lock.name!.includes(tab.account()!.id),
    )!
    const request = navigator.locks.request.bind(navigator.locks)
    vi.spyOn(navigator.locks, "request").mockImplementation(
      (...asked: Parameters<typeof request>) => {
        // Without a lock, this page cannot hear of it.
        if (asked[0] === name) signInBrowser("B")
        return request(...asked)
      },
    )
    await request(name!, { steal: true }, () => {})
    await becomes(tab, "otherAccount")
  })

  it("looks once more: Firefox can wake it before it sees the sign-out", async () => {
    const tab = await openJoined("A", false)
    const held = async () =>
      ((await navigator.locks.query()).held ?? []).find(({ name }) =>
        name!.includes(tab.account()!.id),
      )
    await navigator.locks.request(
      (await held())!.name!,
      { steal: true },
      () => {},
    )
    await vi.waitFor(async () => expect(await held()).toBeDefined())
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(shows(tab)).toBe("A")
    removeCookie()
    await vi.waitFor(() => expect(shows(tab)).toBe("signedOut"), 3000)
  })
})

describe("a page of the account kept here", () => {
  it("stays when the session is over, and its edits wait", async () => {
    const tab = await openJoined("A")
    server.session = null
    expect(await tab.ask()).toBe("UNAUTHENTICATED")
    expect(tab.state()).toMatchObject({ isSignedIn: false, left: null })
    passTime(31 * 24 * HOUR)
    wakeTabs()
    expect(await tab.note("Maths", "Since")).not.toBeNull()
    expect(await tab.waiting()).toEqual(["Of A", "Since"])
    await tab.signIn("A")
    expect(tab.state().isSignedIn).toBe(true)
    expect(await tab.waiting()).toEqual(["Of A", "Since"])
  })

  it("empties itself when somebody else signs in, and loses nothing", async () => {
    const tab = await openJoined("A")
    signInBrowser("B")
    wakeTabs()
    await becomes(tab, "otherAccount")
    expect(tab.state().left?.lost).toBe(0)
    expect(await readBrowserStorage()).toContain("Of A")
  })
})

describe("a page of the calendar of this browser", () => {
  it("stays there, closed, when it was given to an account", async () => {
    const [first, second] = [await open(), await open()]
    await first.note("Algo", "Before")
    await second.signIn("A")
    wakeTabs()
    await vi.waitFor(() => expect(first.workspace().outdated).toBe(true))
    expect([shows(first), await first.notes()]).toEqual(["local", ["Before"]])
    expect(await first.note("Algo", "Late")).toBeNull()
    expect(first.workspace().failure).toEqual({ reason: "outdated" })
  })

  it("is left alone when its edits are only in memory", async () => {
    const [first, second] = [await open(), await open()]
    first.onStep((step) => {
      if (step === "save") throw new DOMException("Full", "QuotaExceededError")
    })
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({
        subjects: { old: { rawTitle: "old", customTitle: null, note: "Old" } },
      }),
    )
    await first.reload()
    first.onStep(null)
    await first.note("Algo", "Only here")
    await second.signIn("A")
    await first.focus()
    wakeTabs()
    expect(first.workspace().outdated).toBe(false)
    expect(await first.note("Maths", "Again")).not.toBeNull()
    await second.signOut()
    expect(await first.notes()).toEqual(["Again", "Old", "Only here"])
  })
})

describe("a page that emptied itself", () => {
  it("stays empty, whatever comes later, until its student loads it", async () => {
    const tab = await openJoined("A", false)
    const edit = await tab.note("Algo", "Undone")
    const late = Promise.withResolvers<void>()
    const asked = tab.ask(late.promise)
    removeCookie()
    wakeTabs()
    await becomes(tab, "signedOut")
    signInBrowser("A", false)
    late.resolve()
    await asked
    await edit!.undo()
    wakeTabs()
    await tab.focus()
    expect(shows(tab)).toBe("signedOut")
    expect(await tab.notes()).toEqual([])
    await tab.press()
    expect(shows(tab)).toBe("A")
  })
})

describe("a sign-out", () => {
  it("that our server did not hear is finished by the next request", async () => {
    const tab = await openJoined("A")
    server.isOnline = false
    await tab.signOut()
    expect(readSignedIn()).toBeNull()
    expect(tab.state().left).toMatchObject({ isCleaned: false })
    expect(server.session).not.toBeNull()
    await tab.press()
    expect(shows(tab)).toBe("signedOut")
    server.isOnline = true
    await tab.press()
    expect([shows(tab), server.session]).toEqual(["local", null])
  })

  it("does not take a later sign-in with it", async () => {
    const [old, tab] = [await openJoined("A", false), await open()]
    await tab.join()
    const leave = old.account()!.leave
    await tab.signOut()
    await becomes(old, "signedOut")
    await tab.signIn("A")
    await tab.join()
    await tab.note("Algo", "Of the new sign-in")
    await leave(() => Promise.resolve())
    await tab.reload()
    expect(tab.state().isSignedIn).toBe(true)
    expect(await tab.notes()).toEqual(["Of the new sign-in"])
  })

  it("tried again removes nothing of a student who came back", async () => {
    const [old, tab] = [await openJoined("A"), await open()]
    refuse(old, isLocal)
    await old.signOut()
    expect(old.state().left).toMatchObject({ isCleaned: false })
    old.onStep(null)
    await tab.signIn("A", false)
    await tab.join()
    await tab.note("Algo", "Of the new sign-in")
    await old.cleanLeft()
    wakeTabs()
    expect(shows(tab)).toBe("A")
    expect(await tab.notes()).toEqual(["Of the new sign-in"])
  })

  it("tried again leaves the kept account to a student who came back to it", async () => {
    const [old, tab] = [await openJoined("A", false), await open()]
    await tab.signIn("A")
    await tab.join()
    refuse(old, isLocal)
    await old.signOut()
    expect(old.state().left).toMatchObject({ isCleaned: false })
    old.onStep(null)
    await tab.signIn("A")
    await tab.note("Algo", "Since")
    await old.cleanLeft()
    await tab.reload()
    expect([shows(tab), await tab.notes()]).toEqual(["A", ["Since"]])
  })

  it("counts the edits of the account that this browser keeps for the student", async () => {
    const [inMemory, kept] = [await openJoined("A", false), await open()]
    await kept.signIn("A")
    await kept.join()
    await kept.note("Maths", "One")
    await kept.note("Réseaux", "Two")
    const { readRest, endRest } = inMemory.account()!
    const read = await readRest()
    expect(read).toMatchObject({ unsent: 2, hasOtherTabs: false })
    await kept.note("Maths", "Changed since")
    const now = await endRest(read)
    expect(now).toMatchObject({ unsent: 2 })
    expect(await kept.note("Maths", "Again")).not.toBeNull()
    expect(await endRest((await endRest(now!))!)).toBeNull()
    expect(await kept.note("Maths", "Late")).toBeNull()
  })

  it("does not ask again about the same edits of that account after a send that failed", async () => {
    const [inMemory, kept] = [await openJoined("A", false), await open()]
    await kept.signIn("A")
    await kept.join()
    await kept.note("Maths", "One")
    const { readRest, endRest } = inMemory.account()!
    const read = await readRest()
    expect(read).toMatchObject({ unsent: 1 })
    // As the engine does: it writes down why.
    const { memory } = await kept.storage().read([])
    await kept.apply({ do: "remember", memory: memory! })
    expect(await endRest(read)).toBeNull()
  })

  it("counts a text that the kept account still offers", async () => {
    const [inMemory, kept] = [await openJoined("A", false), await open()]
    await kept.signIn("A")
    await kept.join()
    const { readRest, endRest } = inMemory.account()!
    const read = await readRest()
    expect(read.unsent).toBe(0)
    await kept.keepOnlyAnOffer()
    const now = await endRest(read)
    expect(now).toMatchObject({ unsent: 1 })
    expect(await endRest(now!)).toBeNull()
  })

  it.each([true, false])(
    "ends at once an account that nobody joined yet, box ticked: %s",
    async (keep) => {
      const [old, tab] = [await open(), await open()]
      await old.signIn("A", keep)
      await tab.signIn("A")
      const { readRest, endRest, leave } = old.account()!
      expect(await endRest(await readRest())).toBeNull()
      // The page that signs out sleeps here. No other one can join any more.
      wakeTabs()
      await becomes(tab, "signedOut")
      await tab.reload()
      await tab.join()
      expect(await tab.note("Algo", "Of the new account")).not.toBeNull()
      await leave(() => Promise.resolve())
      await tab.reload()
      expect(await tab.notes()).toEqual(["Of the new account"])
    },
  )

  it("asks again when another page came since, or cannot be known", async () => {
    const tab = await openJoined("A", false)
    const { readRest, endRest } = tab.account()!
    const read = await readRest()
    expect(read).toMatchObject({ unsent: 0, hasOtherTabs: false })
    await open()
    expect(await endRest(read)).toMatchObject({ hasOtherTabs: true })
    refuse(tab, isLocal)
    expect(await readRest()).toMatchObject({
      unsent: 0,
      hasOtherTabs: true,
    })
  })
})

describe("the answer of our server that a session is over", () => {
  it("is about an older sign-in: the page keeps the new one, and asks again", async () => {
    const tab = await openJoined("A")
    const late = Promise.withResolvers<void>()
    server.session = null
    const asked = tab.ask(late.promise)
    // Our server decides, and its answer is on the way.
    await new Promise((resolve) => setTimeout(resolve, 20))
    signInBrowser("A")
    late.resolve()
    expect(await asked).toBe("UNAUTHENTICATED")
    expect(readSignedIn()).not.toBeNull()
    expect(tab.state()).toMatchObject({ isSignedIn: true, left: null })
    expect(await tab.ask()).toBe("accepted")
  })
})

describe("the account that this browser keeps", () => {
  it("is not removed by a page that cannot read which one it is", async () => {
    const [inMemory, kept] = [await openJoined("A", false), await open()]
    await kept.signIn("A")
    await kept.join()
    await kept.note("Algo", "Kept")
    localStorage.removeItem(ACCOUNT_STORAGE_KEY)
    refuse(inMemory, isLocal)
    await inMemory.account()!.leave(() => Promise.resolve(), true)
    expect(inMemory.state().left).toMatchObject({ isCleaned: false })
    signInBrowser("A")
    inMemory.onStep(null)
    await kept.reload()
    expect(await kept.notes()).toEqual(["Kept"])
  })

  it("is never said to be removed by a page that can read nothing at all", async () => {
    const kept = await openJoined("A")
    expect(await kept.ask()).toBe("accepted")
    const blocked = await open()
    const read = vi.spyOn(Storage.prototype, "getItem")
    read.mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError")
    })
    refuse(blocked, isLocal)
    await blocked.reload()
    expect(blocked.storage().keeps).toBe("blocked")
    await blocked.signOut()
    expect(blocked.state().left).toMatchObject({ isCleaned: false })
    read.mockRestore()
    blocked.onStep(null)
    await blocked.press()
    await becomes(kept, "signedOut")
    expect(shows(blocked)).toBe("local")
  })

  it("takes no edit once it is deleted, from any page", async () => {
    const [first, second] = [await openJoined("A"), await open()]
    await engineOf(first).accountDeleted()
    expect(await second.note("Algo", "Late")).toBeNull()
    await becomes(second, "signedOut")
    expect(await readBrowserStorage()).not.toContain("Late")
  })

  it("shows nothing in a page that was loading when it was deleted", async () => {
    const [first, second] = [await openJoined("A"), await open()]
    let opens = 0
    // It read that the account is there, and opens it now.
    const { asleep, wake } = sleepAt(
      second,
      (step, name) =>
        step === "open" && name !== DATABASE_NAME && (opens += 1) === 2,
    )
    const loading = second.reload()
    await asleep
    await first.deleteAccount()
    wake()
    await loading
    // It was not on the screen yet: the page decides again.
    expect([shows(second), await second.notes()]).toEqual(["local", []])
    expect(await readBrowserStorage()).not.toContain("Of A")
  })

  it("is deleted when our server says so, and the page says what is lost", async () => {
    const tab = await openJoined("A")
    server.deleted.add("A")
    expect(await tab.ask()).toBe("ACCOUNT_DELETED")
    expect(tab.state().left).toMatchObject({
      because: "deleted",
      lost: 1,
      isCleaned: true,
    })
    expect(readSignedIn()).toBeNull()
    expect(await readBrowserStorage()).not.toContain("Of A")
  })

  it("gives the engine nothing to send once it ended", async () => {
    const tab = await openJoined("A")
    const { revision } = await tab.storage().read([])
    expect(await endKept((await readKept())!, revision)).toEqual({
      ending: "erase",
      unsent: 1,
    })
    const write = () =>
      tab.storage().apply([{ do: "remember", memory: JOINED }], revision)
    expect(await write()).toBe("stale")
    const now = await tab.storage().read([])
    expect(now.queue).toEqual([])
    // An engine that insists hears of it, and does not try for ever.
    await expect(
      tab.storage().apply([{ do: "remember", memory: JOINED }], now.revision),
    ).rejects.toThrow()
  })

  it("does not give a calendar of 31 days ago to the next student", async () => {
    const tab = await open()
    await tab.note("Algo", "Before")
    await tab.signIn("A")
    await tab.joinWithoutAdding()
    signInBrowser("B")
    passTime(31 * 24 * HOUR)
    await tab.reload()
    expect(await tab.remove(0)).toEqual({ status: "done" })
    expect([shows(tab), await tab.notes()]).toEqual(["B", []])
    expect(await readBrowserStorage()).not.toContain("Before")
  })
})

describe("the page of a student who came back from the sign-in", () => {
  it("never shows the student of before: signed out elsewhere, then B", async () => {
    const [old, tab] = [await openJoined("A"), await open()]
    await old.signOut()
    await tab.signIn("A")
    await tab.join()
    await tab.note("Algo", "Of A")
    signInBrowser("B")
    server.isOnline = false
    await old.press()
    expect([shows(old), await old.notes()]).toEqual(["question", []])
  })
})
