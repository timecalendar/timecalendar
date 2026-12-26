import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeEventData } from "../../calendar/testing/workspace"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import { emptyBrowser, openTab, type Tab } from "../testing/tabs"

// The message with "Cancel" is still on a page when another page of this browser
// signs somebody else in. No page hears of another here: the click comes first.

const opened: Tab[] = []
const open = async () => {
  const tab = await openTab()
  opened.push(tab)
  return tab
}
const readDatabases = async () =>
  (JSON.parse(await readBrowserStorage()) as { databases: unknown }).databases

/** One edit of each kind that can be taken back, and how to do it. */
async function editAll(tab: Tab) {
  const act = tab.actions()
  const algo = {
    ...makeEventData({ uid: "td-1", title: "Algo TD" }),
    calendarId: "none",
  }
  const event = await act.addPersonalEvent({
    title: "Dentist of A",
    color: "#E91E63",
    time: {
      startsAt: new Date("2026-12-14T08:30:00.000Z"),
      endsAt: new Date("2026-12-14T09:00:00.000Z"),
    },
    location: null,
    description: null,
  })
  await act.addTask(algo, "Task of A")
  await vi.waitFor(() => expect(tab.workspace().tasks).toHaveLength(1))
  const saved = [
    await act.hideClass(algo, "occurrence"),
    await act.hideClass(algo, "subject"),
    await act.setEventExamStatus(algo, true, "occurrence"),
    await tab.note("Algo", "Note of A"),
    await act.removeTask(tab.workspace().tasks[0]!.id),
    await act.changePersonalEvent(event!.value, { title: "Doctor of A" }),
    await act.removePersonalEvent(event!.value),
  ]
  expect(saved).not.toContain(null)
  return saved.map((edit) => edit!.undo)
}
/** Every message is clicked twice, the last one first. */
async function clickAll(undos: (() => Promise<void>)[]) {
  for (const undo of undos.toReversed()) await Promise.all([undo(), undo()])
}

beforeEach(() => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const tab of opened.splice(0)) await tab.close()
  await emptyBrowser()
})

describe("an undo of a student, once another one signed in", () => {
  const signOut = async (tab: Tab) => {
    await tab.signOut()
    await tab.press()
    await tab.signIn("B")
  }
  const remove = async (tab: Tab) => {
    await tab.signIn("B")
    const { unsent } = tab.state().question!
    expect(await tab.remove(unsent)).toEqual({ status: "done" })
  }
  it.each([
    ["the first one signed out", signOut],
    ["the kept account was removed", remove],
  ])("writes nothing: %s", async (_, change) => {
    const next = await open()
    await next.signIn("A")
    await next.join()
    const late = await open()
    const undos = await editAll(late)
    await change(next)
    await next.join()
    await next.note("Maths", "Of B")
    expect(next.student()).toBe("B")
    const before = await readDatabases()

    await clickAll(undos)
    expect(await readDatabases()).toEqual(before)
    expect(await next.notes()).toEqual(["Of B"])
    expect(next.workspace()).toMatchObject({ personalEvents: [], tasks: [] })
  })

  it("writes nothing when only the page of the first one had the account", async () => {
    const late = await open()
    await late.signIn("A", false)
    await late.join()
    const undos = await editAll(late)
    const next = await open()
    await next.signIn("B")
    await next.join()
    const before = await readDatabases()

    await clickAll(undos)
    expect(await readDatabases()).toEqual(before)
    expect(late.state().left?.because).toBe("otherAccount")
    expect(late.workspace()).toMatchObject({ personalEvents: [], tasks: [] })
  })

  it.each([true, false])(
    "writes nothing when it is of before any account, the second one joined: %s",
    async (isJoined) => {
      const late = await open()
      const undos = await editAll(late)
      const next = await open()
      await next.signIn("A")
      await next.join()
      await signOut(next)
      if (isJoined) await next.join()
      expect(next.student()).toBe("B")
      const before = await readDatabases()

      await clickAll(undos)
      expect(await readDatabases()).toEqual(before)
    },
  )
})

describe("an undo", () => {
  it("can be played again when nothing was saved", async () => {
    const tab = await open()
    const saved = await tab.note("Algo", "Note")
    tab.onStep((step) => {
      if (step === "save") throw new DOMException("Full", "QuotaExceededError")
    })
    await saved!.undo()
    expect(await tab.notes()).toEqual(["Note"])
    expect(tab.workspace().failure).not.toBeNull()
    tab.onStep(null)
    await saved!.undo()
    expect(await tab.notes()).toEqual([])
  })

  it.each([false, true])(
    "works once: what the student does after it stays, with an account: %s",
    async (hasAccount) => {
      const tab = await open()
      if (hasAccount) {
        await tab.signIn("A")
        await tab.join()
      }
      const undos = await editAll(tab)
      await clickAll(undos)
      await vi.waitFor(() =>
        expect(tab.workspace()).toMatchObject({
          tasks: [{ text: "Task of A" }],
          personalEvents: [{ color: "#E91E63" }],
        }),
      )
      const { tasks, personalEvents } = tab.workspace()
      await tab.actions().removeTask(tasks[0]!.id)
      await tab.actions().removePersonalEvent(personalEvents[0]!.id)
      await tab.note("Algo", "Note of A")
      const before = await readDatabases()

      await clickAll(undos)
      expect(await readDatabases()).toEqual(before)
    },
  )
})
