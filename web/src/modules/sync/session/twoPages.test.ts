import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE_NAME } from "../../calendar/store/localDatabase"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  type Tab,
  tellTabs,
  wakeTabs,
} from "../testing/tabs"
import { readAccountMarker } from "./accountMarker"

// Two pages of one browser. Neither hears of the other unless the test says so.

const databases = async () =>
  (await indexedDB.databases()).map(({ name }) => name!)
const marker = () => readAccountMarker()

const queueOf = async (tab: Tab) => (await tab.storage().read([])).queue

let first: Tab
let second: Tab
const opened: Tab[] = []
const open = async () => {
  const tab = await openTab()
  opened.push(tab)
  return tab
}

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  first = await open()
  await first.addCalendar("one", "L3")
  await first.note("Algo", "Before")
  second = await open()
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const tab of opened.splice(0)) await tab.close()
  await emptyBrowser()
})

describe("two sign-ins at once", () => {
  it("give one account, which a sign-out erases whole", async () => {
    await Promise.all([first.signIn("A"), second.signIn("A")])
    expect((await databases()).toSorted()).toEqual(
      [marker()!.account!.database, DATABASE_NAME].toSorted(),
    )
    await first.join()
    await first.note("Algo", "From the first")
    expect(await second.notes()).toEqual(["From the first"])
    await second.signOut()
    expect(await databases()).toEqual([DATABASE_NAME])
    expect(await readBrowserStorage()).not.toMatch(/From the first|Before|L3/)
  })

  it("of two students keep each one's data apart", async () => {
    await first.signIn("A")
    await first.join()
    await first.note("Algo", "Of A")
    await second.signIn("B")
    expect(await second.notes()).toEqual([])
    expect(await first.note("Algo", "Late")).toBeNull()
    tellTabs()
    expect(await first.notes()).toEqual([])
    expect(first.state().account).toBeNull()
    await second.signIn("A")
    expect(await second.notes()).toEqual(["Of A"])
    expect(await queueOf(second)).toHaveLength(1)
  })
})

describe("an edit of a page that did not hear of the sign-in", () => {
  it("goes to the account, and comes back when it is cancelled", async () => {
    await first.signIn("A")
    expect(await second.note("Maths", "Meanwhile")).not.toBeNull()
    expect(second.account()?.person).toBe("A")
    expect(await first.notes()).toEqual(["Before", "Meanwhile"])
    await first.signOut("putBack")
    await first.closeLeft()
    expect(await first.notes()).toEqual(["Before", "Meanwhile"])
  })

  it("is never lost while the sign-in runs", async () => {
    const [, ...edits] = await Promise.all([
      first.signIn("A"),
      ...["1", "2", "3", "4", "5", "6"].map((text) =>
        second.note(`Subject ${text}`, text),
      ),
    ])
    expect(edits).not.toContain(null)
    await first.signOut("putBack")
    await first.closeLeft()
    expect(await first.notes()).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "Before",
    ])
  })
})

describe("a page that closes in the middle of a sign-in", () => {
  /** All that a page writes, up to the marker, which it does not reach. */
  const stopBeforeMarker = async () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => new Promise(() => {}) as never)
    await first.signIn("A").catch(() => {})
    setItem.mockRestore()
    expect(marker()).toBeNull()
  }

  it("leaves an account that the next page opens", async () => {
    await stopBeforeMarker()
    const next = await open()
    expect(next.account()?.person).toBe("A")
    expect(await next.notes()).toEqual(["Before"])
    await next.signOut("putBack")
    await next.closeLeft()
    expect(await next.notes()).toEqual(["Before"])
  })

  it("leaves the workspace when the account was not filled", async () => {
    await stopBeforeMarker()
    const [database] = (await databases()).filter(
      (name) => name !== DATABASE_NAME,
    )
    await first.close()
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(database!).addEventListener("success", resolve)
    })
    const next = await open()
    expect(next.account()).toBeNull()
    expect(await next.notes()).toEqual(["Before"])
    expect(await next.note("Algo", "After")).not.toBeNull()
    expect(await next.notes()).toEqual(["After"])
  })
})

describe("a page that sleeps in the middle of a sign-in", () => {
  it("finds the account of another one when it wakes, and starts again", async () => {
    const slow = await open()
    const module = await import("./beforeAccount")
    const { giveToAccount } = module
    const copied = Promise.withResolvers<void>()
    const asleep = Promise.withResolvers<void>()
    vi.spyOn(module, "giveToAccount").mockImplementationOnce(
      async (...given) => {
        const writes = await giveToAccount(...given)
        copied.resolve()
        await asleep.promise
        return writes
      },
    )
    const signIn = slow.signIn("A")
    await copied.promise
    // The browser gives the lock to a page that waited for too long.
    await navigator.locks.request("tc-web-account", { steal: true }, () => {})
    await second.signIn("B")
    await second.join()
    await second.note("Maths", "Of B")
    asleep.resolve()
    await signIn

    expect(marker()).toMatchObject({
      account: { person: "A" },
      held: [{ person: "B" }],
      leftovers: [],
    })
    expect(await databases()).toHaveLength(3)
    expect(await slow.notes()).toEqual([])
    await second.signIn("B")
    expect(await second.notes()).toEqual(["Before", "Of B"])
    expect(await queueOf(second)).toHaveLength(1)
  })
})

describe("pages that keep nothing of the account", () => {
  beforeEach(async () => {
    await first.signIn("A", false)
    await second.signIn("A", false)
    await first.join()
    await second.join()
  })

  it("count the edits that the other one did not send, before a sign-out", async () => {
    await second.note("Algo", "One")
    await second.note("Maths", "Two")
    expect(await first.account()!.countElsewhere()).toBe(2)
    expect(await second.account()!.countElsewhere()).toBe(0)
    expect(await first.account()!.leave({ before: "erase" })).toEqual({
      status: "ask",
      elsewhere: 2,
    })
    expect(await second.notes()).toEqual(["One", "Two"])
    expect(first.account()).not.toBeNull()
    expect(
      await first.account()!.leave({ before: "erase", elsewhere: 2 }),
    ).toEqual({ status: "left" })
    await vi.waitFor(() =>
      expect(second.state()).toEqual({
        account: null,
        left: "signedOut",
        lost: 2,
      }),
    )
    expect(await second.notes()).toEqual([])
  })

  it("ask again when an edit came after the question", async () => {
    const elsewhere = await first.account()!.countElsewhere()
    await second.note("Algo", "After the question")
    expect(
      await first.account()!.leave({ before: "erase", elsewhere }),
    ).toEqual({ status: "ask", elsewhere: 1 })
    expect(await second.notes()).toEqual(["After the question"])
  })

  it("stay open when somebody else signs out", async () => {
    const third = await open()
    await third.signIn("B", false)
    await third.signOut()
    tellTabs()
    wakeTabs()
    expect([first, second].map((tab) => tab.account()?.person)).toEqual([
      "A",
      "A",
    ])
  })

  it("are empty when they wake after a sign-out that they missed", async () => {
    await second.note("Algo", "Asleep")
    // What the browser does to a page that sleeps: no code of it runs, and the
    // end of its lock comes when it wakes.
    const isIts = ({ name = "" }) =>
      name.includes(second.account()!.id) || name.startsWith("tc-web-memory")
    const { held } = await navigator.locks.query()
    expect(held!.filter(isIts)).toHaveLength(2)
    vi.spyOn(navigator.locks, "query").mockResolvedValue({
      held: [],
      pending: [],
    })
    wakeTabs()
    await vi.waitFor(() =>
      expect(second.state()).toMatchObject({ left: "signedOut", lost: 1 }),
    )
    expect(await second.notes()).toEqual([])
  })
})

describe("a sign-out in a page that keeps nothing, next to one that does", () => {
  beforeEach(async () => {
    await first.signIn("A", false)
    await second.signIn("A")
    expect(first.account()!.storage.keeps).toBe("nothing")
    expect(second.account()!.storage.keeps).toBe("device")
  })

  it("puts back what the other one never gave to the account", async () => {
    await first.join()
    expect(await first.signOut("erase")).toMatchObject({ status: "left" })
    await first.closeLeft()
    expect(await first.notes()).toEqual(["Before"])
  })

  it("puts back nothing that the other one gave to the account", async () => {
    await second.join()
    expect(await first.signOut("putBack")).toMatchObject({ status: "left" })
    await first.closeLeft()
    expect(await first.notes()).toEqual([])
    expect(await readBrowserStorage()).not.toMatch(/Before|L3/)
  })
})

describe("two pages that send", () => {
  it("send each edit once", async () => {
    await first.signIn("A")
    await first.join()
    tellTabs()
    await second.notes()
    await first.note("Algo", "Once")
    const sent: unknown[] = []
    const accept = async (notes: unknown[]) => {
      sent.push(...notes)
      await new Promise((resolve) => setTimeout(resolve, 10))
      return "accepted" as const
    }
    await Promise.all([first.send(accept), second.send(accept)])
    expect(sent).toEqual(["Once"])
  })
})

describe("a browser without Web Locks", () => {
  it("opens no account, and keeps its calendar as before", async () => {
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent })
    const before = await readBrowserStorage()
    expect(first.canOpenAccount()).toBe(false)
    for (const keep of [true, false])
      await expect(first.signIn("A", keep)).rejects.toThrow()
    expect(await readBrowserStorage()).toBe(before)
    expect(first.state().account).toBeNull()
    expect(await first.notes()).toEqual(["Before"])
    expect(await first.note("Algo", "After")).not.toBeNull()
  })
})

describe("the pages of a student who signs out", () => {
  it("are emptied when they wake, though nobody told them", async () => {
    await first.signIn("A")
    await first.join()
    tellTabs()
    expect(await second.notes()).toEqual(["Before"])
    await first.signOut()
    expect(await second.note("Algo", "Late")).toBeNull()
    wakeTabs()
    expect(await second.notes()).toEqual([])
    expect(second.state().left).toBe("signedOut")
    expect(await readBrowserStorage()).not.toMatch(/Late|Before/)
  })
})
