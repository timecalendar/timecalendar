import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  server,
  signInBrowser,
  type Tab,
  wakeTabs,
} from "../testing/tabs"

// Somebody else signs in than the student whose account this browser keeps.

let tab: Tab
const opened: Tab[] = []
const open = async () => {
  const next = await openTab()
  opened.push(next)
  return next
}
const question = () => tab.state().question!
const queueOf = async ({ storage }: Tab) => (await storage().read([])).queue
const readDatabases = async () =>
  (JSON.parse(await readBrowserStorage()) as { databases: unknown }).databases

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  tab = await open()
  await tab.note("Algo", "Before")
  await tab.signIn("A")
  await tab.join()
  await tab.note("Algo", "Of A")
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const one of opened.splice(0)) await one.close()
  await emptyBrowser()
})

describe("the question about the account kept here", () => {
  it.each([true, false])(
    "shows nothing of anybody and changes nothing, box ticked: %s",
    async (keep) => {
      const before = await readDatabases()
      await tab.signIn("B", keep)
      expect(tab.state()).toMatchObject({
        account: null,
        question: { unsent: 1 },
        left: null,
      })
      expect(tab.workspace()).toMatchObject({ status: "loading", subjects: {} })
      expect(await tab.note("Algo", "Late")).toBeNull()
      await tab.reload()
      expect(question().unsent).toBe(1)
      expect(await readDatabases()).toEqual(before)
    },
  )

  it("gives the account back when the new session is cancelled", async () => {
    const before = await readDatabases()
    await tab.signIn("B")
    await tab.cancel()
    expect([tab.student(), tab.state().question]).toEqual(["A", null])
    expect(tab.state().isSignedIn).toBe(false)
    expect(await tab.notes()).toEqual(["Of A"])
    expect(await queueOf(tab)).toHaveLength(1)
    expect(await readDatabases()).toEqual(before)
  })

  it.each([true, false])(
    "removes the account, then opens the new one, box ticked: %s",
    async (keep) => {
      await tab.signIn("B", keep)
      expect(await tab.remove(1)).toEqual({ status: "done" })
      expect([tab.student(), tab.state().question]).toEqual(["B", null])
      expect(await tab.notes()).toEqual([])
      expect(await readBrowserStorage()).not.toMatch(/Of A|Before/)
    },
  )

  it("asks again when the number is not the one that was read", async () => {
    const other = await open()
    await tab.signIn("B")
    expect(await other.note("Maths", "Meanwhile")).not.toBeNull()
    expect(await tab.remove(1)).toEqual({ status: "ask", unsent: 2 })
    expect(await other.notes()).toEqual(["Meanwhile", "Of A"])
    expect(await tab.remove(1)).toEqual({ status: "ask", unsent: 2 })
    expect(await tab.remove(2)).toEqual({ status: "done" })
    expect(tab.student()).toBe("B")
    wakeTabs()
    await vi.waitFor(() =>
      expect(other.state()).toMatchObject({
        account: null,
        left: { because: "otherAccount" },
      }),
    )
    expect(await other.notes()).toEqual([])
  })

  it("tells of a text still offered, when nothing else is left", async () => {
    await tab.keepOnlyAnOffer()
    await tab.signIn("B")
    expect(question().unsent).toBe(1)
    expect(await tab.remove(0)).toEqual({ status: "ask", unsent: 1 })
    expect(await tab.remove(1)).toEqual({ status: "done" })
    expect(tab.student()).toBe("B")
  })

  it("asks again when an edit took the place of another one", async () => {
    const other = await open()
    await tab.signIn("B")
    await other.note("Algo", "Changed since")
    expect(await tab.remove(1)).toEqual({ status: "ask", unsent: 1 })
    expect(await other.notes()).toEqual(["Changed since"])
  })

  it("changes nothing while the browser does not open the account", async () => {
    await tab.signIn("B")
    const before = await readDatabases()
    tab.onStep((step) =>
      step === "open" ? Promise.reject(new Error("Not opened")) : undefined,
    )
    expect(await tab.remove(1)).toEqual({ status: "failed" })
    expect(question().unsent).toBe(1)
    tab.onStep(null)
    expect(await readDatabases()).toEqual(before)
    expect(await tab.remove(1)).toEqual({ status: "done" })
  })

  it("does nothing to another account than the one it is about", async () => {
    const other = await open()
    await tab.signIn("B")
    await other.reload()
    expect(await other.remove(1)).toEqual({ status: "done" })
    await other.join()
    await other.note("Algo", "Of B")
    expect(await tab.remove(1)).toEqual({ status: "done" })
    expect(tab.student()).toBe("B")
    expect(await tab.notes()).toEqual(["Of B"])
  })

  it.each([
    ["cancel", () => tab.cancel()],
    ["remove", () => tab.remove(1)],
  ])(
    "only loads the page when the student came back meanwhile: %s",
    async (_, answer) => {
      await tab.signIn("B")
      signInBrowser("A")
      await answer()
      expect(server.session).toMatchObject({ person: "A" })
      expect([tab.student(), tab.state().isSignedIn]).toEqual(["A", true])
      expect(await tab.notes()).toEqual(["Of A"])
    },
  )

  it("goes on with a removal that stopped halfway", async () => {
    await tab.signIn("B")
    let transactions = 0
    tab.onStep((step) => {
      if (step === "save") transactions += 1
      if (transactions > 0 && step === "open")
        return Promise.reject(new Error("Not opened"))
    })
    expect(await tab.remove(1)).toEqual({ status: "notCleaned" })
    expect(tab.state()).toMatchObject({ account: null, question: {} })
    tab.onStep(null)
    expect(await tab.remove(1)).toEqual({ status: "done" })
    expect(tab.student()).toBe("B")
    expect(await readBrowserStorage()).not.toMatch(/Of A|Before/)
  })

  it("does not know the number of a database that does not open", async () => {
    const refuse = (step: string, name: string) =>
      step === "open" && name.startsWith("tc-account-")
        ? Promise.reject(new Error("Not opened"))
        : undefined
    tab.onStep(refuse)
    await tab.signIn("B")
    tab.onStep(null)
    expect(question().unsent).toBeNull()
    // It can be read by now: the student was not told this number.
    expect(await tab.remove(null)).toEqual({ status: "ask", unsent: 1 })
    expect(await tab.remove(1)).toEqual({ status: "done" })
    expect(tab.student()).toBe("B")
  })
})

describe("the calendar of before, when somebody else signs in", () => {
  it("is asked about again when the first student did not add it", async () => {
    await tab.signOut()
    await tab.press()
    await tab.note("Algo", "Of this browser")
    await tab.signIn("A")
    await tab.joinWithoutAdding()
    await tab.note("Algo", "Of A")
    await tab.signIn("B")
    expect(await tab.remove(1)).toEqual({ status: "done" })
    expect(await tab.notes()).toEqual(["Of this browser"])
  })

  it("comes without a question when the first student never joined", async () => {
    await tab.signOut()
    await tab.press()
    await tab.note("Algo", "Of this browser")
    await tab.signIn("A")
    await tab.signIn("B")
    expect(tab.state().question).toBeNull()
    expect(tab.student()).toBe("B")
    expect(await tab.notes()).toEqual(["Of this browser"])
  })
})

/** Our server says to a page of A that the session is of somebody else. */
const refuseSync = () =>
  tab.send(() =>
    Promise.resolve({
      status: "error",
      code: "OTHER_ACCOUNT",
      retryAfter: null,
    }),
  )

describe("a page that hears from our server that somebody else is there", () => {
  it("empties itself, and asks the question once it is loaded again", async () => {
    signInBrowser("B")
    await refuseSync()
    const left = { because: "otherAccount", lost: 0, isCleaned: true }
    expect(tab.state()).toMatchObject({ account: null, question: null, left })
    expect(await tab.notes()).toEqual([])
    expect(await readBrowserStorage()).toContain("Of A")
    await tab.press()
    expect(tab.state()).toMatchObject({ left: null, question: { unsent: 1 } })
  })

  it("empties itself while the cookie still names its student", async () => {
    await refuseSync()
    expect(tab.state().left?.because).toBe("otherAccount")
    expect(await tab.notes()).toEqual([])
  })

  it("removes nothing of its account after that", async () => {
    const first = tab.account()!
    signInBrowser("B")
    await refuseSync()
    await first.leave(() => Promise.reject(new Error("Nobody asks")))
    expect(tab.state().left).toMatchObject({ because: "otherAccount" })
    expect(server.session).toMatchObject({ person: "B" })
    expect(await readBrowserStorage()).toContain("Of A")
  })
})
