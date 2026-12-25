import "fake-indexeddb/auto"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { makeEventData, makeSynced } from "@/modules/calendar/testing/workspace"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import * as screens from "../screens"
import { AccountContext } from "../data/accountContext"
import {
  newWorld,
  openJoined,
  openPage,
  type Page,
  schoolCalendar,
  world,
} from "../testing/accountBrowser"
import { useSignOut } from "./useSignOut"

// The real engine and the real account of a page, under the question that says
// how many edits a sign-out loses.

/** For the button that puts a copy back. */
async function setAside(page: Page) {
  const { read, apply } = page.state().account!.storage
  const savedAt = new Date().toISOString()
  await apply([{ do: "setAside", savedAt }], (await read([])).revision)
}
/** The question of a sign-out that loses one item. */
async function ask(page: Page) {
  const value = {
    account: page.account,
    screens,
    deleting: { deletion: null, begin: () => Promise.resolve() },
    choosing: { isChoosing: false, begin: () => Promise.resolve() },
  }
  const { result } = renderHook(useSignOut, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AccountContext value={value}>{children}</AccountContext>
    ),
  })
  await waitFor(() => expect(result.current.loss?.count).toBe(1))
  await waitFor(() => expect(result.current.isRunning).toBe(false))
  return result
}
type Question = Awaited<ReturnType<typeof ask>>
/** Our server does not get the edit while the question is on the screen. */
async function askWithUnsent() {
  const page = await openJoined("A")
  await setAside(page)
  world.losesEdits = true
  await page.note("Algo", "Not sent")
  return { page, question: await ask(page) }
}

const long = makeEventData({ uid: "é".repeat(290), title: "Algo" })
const sibling = makeEventData({ uid: "algo-2", title: "Algo" })
const mark = (
  page: Page,
  event: typeof long,
  isExam: boolean,
  scope: "subject" | "occurrence",
) => {
  const { id } = page.workspace().calendars.find(({ name }) => name === "M1")!
  const ofPage = { ...event, calendarId: id }
  return page.actions.setEventExamStatus(ofPage, isExam, scope)
}
/** An exam mark on a class whose id no account can take: a sign-out loses it. */
async function openMarked() {
  const page = await openJoined("A")
  schoolCalendar("long", "M1")
  await page.actions.addCalendar(
    { token: "long", name: "M1" },
    {
      result: makeSynced("long", "M1", [long, sibling]),
      syncedAt: "2026-12-14T08:00:00.000Z",
    },
  )
  await page.client.syncNow()
  await setAside(page)
  await mark(page, long, true, "occurrence")
  await page.client.syncNow()
  return page
}
/** "Every class with this name is an exam", then: not this one. */
async function markAgain(page: Page) {
  await mark(page, sibling, true, "subject")
  await page.client.syncNow()
  await mark(page, long, false, "occurrence")
}

const press = async (question: Question, button: "signOut" | "putBack") => {
  act(() => question.current[button]())
  await waitFor(() => expect(question.current.isRunning).toBe(true))
  await waitFor(() => expect(question.current.isRunning).toBe(false))
}
const revisionOf = async (page: Page) =>
  (await page.state().account!.storage.read([])).revision

beforeEach(async () => {
  installBrowserLocks()
  await newWorld()
})
afterEach(newWorld)

describe.each(["signOut", "putBack"] as const)("[%s]", (button) => {
  it("does not ask about the same edits again after a send that failed", async () => {
    const { page, question } = await askWithUnsent()
    const before = await revisionOf(page)
    await act(() => page.client.syncNow())
    expect(await revisionOf(page)).not.toBe(before)
    await press(question, button)
    expect(question.current.askedAgain).toBe(0)
    expect(page.account.session.left.get()).toMatchObject({ isCleaned: true })
  })

  it.each([
    ["the same item, edited again", "Algo", 1],
    ["another item", "Maths", 2],
  ])("asks about %s", async (_, title, count) => {
    const { page, question } = await askWithUnsent()
    await act(() => page.note(title, "Since the question"))
    await act(() => page.client.syncNow())
    await press(question, button)
    expect(question.current.askedAgain).toBe(1)
    expect(question.current.loss?.count).toBe(count)
    expect(page.account.session.left.get()).toBeNull()
    expect(page.notes()).toContain("Since the question")
    // Once the student knows, it goes.
    await press(question, button)
    expect(page.account.session.left.get()).toMatchObject({ isCleaned: true })
  })
  it.each([
    ["this page", false],
    ["another tab", true],
  ])(
    "asks about a mark that no account takes, edited again in %s",
    async (_, isOther) => {
      const page = await openMarked()
      const editor = isOther ? await openPage() : page
      const question = await ask(page)
      await act(() => markAgain(editor))
      await press(question, button)
      expect(question.current.askedAgain).toBe(1)
      expect(page.account.session.left.get()).toBeNull()
      await press(question, button)
      expect(page.account.session.left.get()).toMatchObject({ isCleaned: true })
    },
  )
})
