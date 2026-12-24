import { act, cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
} from "../../store/calendarStore"
import {
  createMemoryBackend,
  type WorkspaceBackend,
} from "../../store/workspaceBackend"
import { CalendarWorkspace } from "./CalendarWorkspace"

const SLOW = "L’ouverture prend plus de temps que prévu. Rechargez la page."

/** The browser answers when the test ends. */
let answer: (backend: WorkspaceBackend) => void = () => {}

beforeEach(async () => {
  await closeWorkspace()
  vi.useFakeTimers()
  void openWorkspace(() => new Promise((resolve) => (answer = resolve)))
})
afterEach(async () => {
  cleanup()
  vi.useRealTimers()
  answer(createMemoryBackend())
  await closeWorkspace()
})

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe("CalendarWorkspace while the calendars are not known", () => {
  it("offers to reload after ten seconds, and shows no empty workspace", async () => {
    renderWithProviders(<CalendarWorkspace />)
    await wait(9000)
    expect(screen.queryByText(SLOW)).not.toBeInTheDocument()
    await wait(2000)
    expect(screen.getByRole("status")).toHaveTextContent(SLOW)
    expect(screen.getByRole("button", { name: "Recharger" })).toBeEnabled()
    await wait(600_000)
    expect(screen.queryByRole("heading")).not.toBeInTheDocument()
  })

  it("says that the page is out of date, with one way to reload", async () => {
    renderWithProviders(<CalendarWorkspace />)
    act(() => useWorkspaceStore.setState({ outdated: true }))
    await wait(20_000)
    const banner = screen.getByRole("alert")
    expect(banner).toHaveTextContent("Cette page n’est plus à jour.")
    expect(within(banner).getByRole("button")).toBeEnabled()
    expect(screen.getAllByRole("button")).toHaveLength(1)
  })
})
