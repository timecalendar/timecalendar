import { configure, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { StandInScene } from "@timecalendar/client-core/sync/testing"
import { beforeEach, expect, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import type { AccountSession } from "../data/accountSource"
import * as page from "../business/reloadPage"
import { AccountPlaces } from "./AccountPlaces"
import { type FakeAccount, type FakePage, makeAccount } from "./fakeAccount"

// For the tests of the dialogs, reached and left with the keyboard. The stories
// show the same steps on a screen of 390 pixels.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const never = () => new Promise<never>(() => undefined)
/** The page that would load again stays as it is. */
export const reload = vi.spyOn(page, "reloadPage").mockImplementation(never)
beforeEach(() => {
  reload.mockClear()
})

export const open = (
  scene: Partial<StandInScene> = {},
  session: Partial<AccountSession> = {},
  page: FakePage = {},
) => {
  const account = makeAccount(scene, session, page)
  renderWithProviders(<AccountPlaces account={account} />)
  return account
}
export const names = ({ client }: FakeAccount) =>
  client.calls.map(([name]) => name)

/** The texts keep "?" on the line of its sentence, with another space. */
const named = (name: string | RegExp) =>
  typeof name === "string"
    ? (found: string) => found.replaceAll("\u00a0", " ") === name
    : name

export const dialog = (name: string | RegExp) =>
  screen.findByRole("dialog", { name: named(name) })

/** The page that took the place of the calendar, whose title has the focus. */
export async function gonePage(name: string) {
  const page = await screen.findByRole("main", { name })
  expect(screen.getAllByRole("main")).toEqual([page])
  expect(screen.queryByRole("menuitem")).toBeNull()
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(screen.getByRole("heading", { level: 1, name })).toHaveFocus()
  return page
}

/** Goes to a button with Tab only, then presses Enter. */
export async function press(name: string | RegExp, role = "button") {
  const button = await screen.findByRole(role, { name })
  await waitFor(() => expect(button).toBeEnabled())
  for (let presses = 0; presses < 30; presses++) {
    if (document.activeElement === button) break
    await userEvent.tab()
  }
  expect(button).toHaveFocus()
  await userEvent.keyboard("{Enter}")
}
export const menuItem = () =>
  screen.findByRole("menuitem", { name: /^Compte et synchronisation/ })
export const openSheet = async () => {
  await press(/^Compte et synchronisation/, "menuitem")
  return dialog("Compte et synchronisation")
}
export const leaveWithEscape = async (name: string | RegExp) => {
  await userEvent.keyboard("{Escape}")
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: named(name) })).toBeNull(),
  )
}
