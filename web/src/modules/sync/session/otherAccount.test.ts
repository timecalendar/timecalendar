import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  server,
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
    expect(await question().cancel()).toEqual({ status: "done" })
    expect(tab.state()).toMatchObject({
      account: { person: "A" },
      question: null,
    })
    expect(server.session).toEqual({ status: "none" })
    expect(await tab.notes()).toEqual(["Of A"])
    expect(await queueOf(tab)).toHaveLength(1)
    expect(await readDatabases()).toEqual(before)
  })

  it.each([true, false])(
    "removes the account, then opens the new one, box ticked: %s",
    async (keep) => {
      await tab.signIn("B", keep)
      expect(await question().remove(1)).toEqual({ status: "done" })
      expect(tab.state()).toMatchObject({
        account: { person: "B" },
        question: null,
      })
      expect(await tab.notes()).toEqual([])
      expect(await readBrowserStorage()).not.toMatch(/Of A|Before/)
    },
  )

  it("asks again when the number is not the one that was read", async () => {
    const other = await open()
    await tab.signIn("B")
    expect(await other.note("Maths", "Meanwhile")).not.toBeNull()
    expect(await question().remove(1)).toEqual({ status: "ask", unsent: 2 })
    expect(await other.notes()).toEqual(["Meanwhile", "Of A"])
    expect(await question().remove(1)).toEqual({ status: "ask", unsent: 2 })
    expect(await question().remove(2)).toEqual({ status: "done" })
    expect(tab.account()?.person).toBe("B")
    wakeTabs()
    await vi.waitFor(() =>
      expect(other.state()).toMatchObject({
        account: null,
        left: { because: "otherAccount" },
      }),
    )
    expect(await other.notes()).toEqual([])
  })

  it("asks again when an edit took the place of another one", async () => {
    const other = await open()
    await tab.signIn("B")
    await other.note("Algo", "Changed since")
    expect(await question().remove(1)).toEqual({ status: "ask", unsent: 1 })
    expect(await other.notes()).toEqual(["Changed since"])
  })

  it("changes nothing while our server does not answer", async () => {
    await tab.signIn("B")
    const before = await readDatabases()
    const { session } = server
    server.session = { status: "unknown" }
    const { cancel, remove } = question()
    expect(await cancel()).toEqual({ status: "failed" })
    expect(await remove(1)).toEqual({ status: "failed" })
    expect(question().unsent).toBe(1)
    expect(await readDatabases()).toEqual(before)
    server.session = session
    expect(await remove(1)).toEqual({ status: "done" })
  })

  it("does nothing to another account than the one it is about", async () => {
    const other = await open()
    await tab.signIn("B")
    await other.follow()
    const { remove } = question()
    expect(await other.state().question!.remove(1)).toEqual({ status: "done" })
    await other.join()
    await other.note("Algo", "Of B")
    expect(await remove(1)).toEqual({ status: "done" })
    expect(tab.account()?.person).toBe("B")
    expect(await tab.notes()).toEqual(["Of B"])
  })

  it("ends no session of the student who came back meanwhile", async () => {
    await tab.signIn("B")
    const { cancel } = question()
    server.session = { status: "signedIn", person: "A", keep: true }
    expect(await cancel()).toEqual({ status: "done" })
    expect(server.session).toMatchObject({ person: "A" })
    expect(tab.account()?.person).toBe("A")
  })

  it("goes on with a removal that stopped halfway", async () => {
    await tab.signIn("B")
    let transactions = 0
    tab.onStep((step) => {
      if (step === "save") transactions += 1
      if (transactions > 0 && step === "open")
        return Promise.reject(new Error("Not opened"))
    })
    expect(await question().remove(1)).toEqual({ status: "notCleaned" })
    expect(tab.state()).toMatchObject({ account: null, question: {} })
    tab.onStep(null)
    expect(await question().remove(1)).toEqual({ status: "done" })
    expect(tab.account()?.person).toBe("B")
    expect(await readBrowserStorage()).not.toMatch(/Of A|Before/)
  })

  it("does not know the number of a database that does not open", async () => {
    const refuse = (step: string, name: string) =>
      step === "open" && name.startsWith("tc-account-")
        ? Promise.reject(new Error("Not opened"))
        : undefined
    server.session = { status: "signedIn", person: "B", keep: true }
    const next = await open()
    next.onStep(refuse)
    await next.follow()
    next.onStep(null)
    // Read when the page opened, before the browser refused.
    expect(next.state().question?.unsent).toBeNull()
    expect(await next.state().question!.remove(null)).toEqual({
      status: "done",
    })
    expect(next.account()?.person).toBe("B")
  })
})

describe("the calendar of before, when somebody else signs in", () => {
  it("is asked about again when the first student did not add it", async () => {
    await tab.signOut()
    await tab.closeLeft()
    await tab.note("Algo", "Of this browser")
    await tab.signIn("A")
    await tab.joinWithoutAdding()
    await tab.note("Algo", "Of A")
    await tab.signIn("B")
    expect(await question().remove(1)).toEqual({ status: "done" })
    expect(await tab.notes()).toEqual(["Of this browser"])
  })

  it("comes without a question when the first student never joined", async () => {
    await tab.signOut()
    await tab.closeLeft()
    await tab.note("Algo", "Of this browser")
    await tab.signIn("A")
    await tab.signIn("B")
    expect(tab.state().question).toBeNull()
    expect(tab.account()?.person).toBe("B")
    expect(await tab.notes()).toEqual(["Of this browser"])
  })
})

/** Our server says to a page of A that the session is of somebody else. */
const refuseSync = (from: Tab) =>
  from.send(() =>
    Promise.resolve({
      status: "error",
      code: "OTHER_ACCOUNT",
      retryAfter: null,
    }),
  )

describe("a page that hears from our server that somebody else is there", () => {
  it("asks the question, and empties nothing stored", async () => {
    server.session = { status: "signedIn", person: "B", keep: true }
    await refuseSync(tab)
    expect(tab.state()).toMatchObject({
      account: null,
      question: { unsent: 1 },
    })
    expect(await tab.notes()).toEqual([])
    expect(await readBrowserStorage()).toContain("Of A")
  })

  it("shows nothing of before when nobody can say who it is", async () => {
    server.session = { status: "unknown" }
    await refuseSync(tab)
    const left = { because: "otherAccount", lost: 0 }
    expect(tab.state()).toMatchObject({ account: null, left })
    await tab.closeLeft()
    expect(tab.state().left).toEqual(left)
    expect(await tab.notes()).toEqual([])

    server.session = { status: "signedIn", person: "B", keep: true }
    await tab.closeLeft()
    expect(tab.state()).toMatchObject({ left: null, question: { unsent: 1 } })
  })

  it("does nothing more once it shows another account", async () => {
    const late = Promise.withResolvers<void>()
    const first = tab.account()!
    server.session = { status: "signedIn", person: "B", keep: true }
    const answer = tab.send(async () => {
      await late.promise
      return { status: "error", code: "OTHER_ACCOUNT", retryAfter: null }
    })
    await tab.follow()
    await question().remove(1)
    await tab.join()
    await tab.note("Algo", "Of B")
    late.resolve()
    await answer
    await first.leave()
    await first.giveWay()
    expect(tab.account()?.person).toBe("B")
    expect(await tab.notes()).toEqual(["Of B"])
    expect(await queueOf(tab)).toHaveLength(1)
  })

  it("does not sign out the same student who came back", async () => {
    const first = tab.account()!
    server.session = { status: "signedIn", person: "B", keep: true }
    await refuseSync(tab)
    await question().cancel()
    await tab.note("Maths", "Since")
    await first.leave()
    expect(await tab.notes()).toEqual(["Of A", "Since"])
    expect(await readBrowserStorage()).toContain("Since")
  })
})
