import "fake-indexeddb/auto"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import * as screens from "../screens"
import { AccountContext } from "../data/accountContext"
import {
  newWorld,
  openJoined,
  type Page,
  world,
} from "../testing/accountBrowser"
import { useSignOut } from "./useSignOut"

// The real engine and the real account of a page, under the question that says
// how many edits a sign-out loses.

/** What our server does not get while the question is on the screen. */
async function askWithUnsent() {
  const page = await openJoined("A")
  // For the button that puts a copy back.
  const { read, apply } = page.state().account!.storage
  const setAside = {
    do: "setAside",
    savedAt: new Date().toISOString(),
  } as const
  await apply([setAside], (await read([])).revision)
  world.losesEdits = true
  await page.note("Algo", "Not sent")
  const value = {
    account: page.account,
    screens,
    deleting: { deletion: null, begin: () => Promise.resolve() },
  }
  const { result } = renderHook(useSignOut, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AccountContext value={value}>{children}</AccountContext>
    ),
  })
  await waitFor(() => expect(result.current.loss?.count).toBe(1))
  await waitFor(() => expect(result.current.isRunning).toBe(false))
  return { page, question: result }
}
type Question = Awaited<ReturnType<typeof askWithUnsent>>["question"]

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
})
