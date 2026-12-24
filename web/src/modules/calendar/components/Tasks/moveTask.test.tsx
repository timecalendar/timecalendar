import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { workspaceActions } from "../../store/calendarStore"
import {
  createMemoryBackend,
  type WorkspaceBackend,
} from "../../store/workspaceBackend"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"
import { TasksStory } from "./TasksStory"

// A screen reader hears the new place of a task once it is saved, and only then.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const algo = makeEventData({ uid: "algo-1", title: "Algo TD" })

let backend: WorkspaceBackend
let heard: string[]
let observer: MutationObserver

const textsOf = () =>
  within(screen.getByRole("list", { name: "Tâches" }))
    .getAllByRole("button", { name: /^Modifier/ })
    .map(({ textContent }) => textContent)
const button = (name: string) => screen.findByRole("button", { name })
const press = async (name: string) => {
  ;(await button(name)).focus()
  await userEvent.keyboard("{Enter}")
}
/** The writes wait until they are let through. */
const holdWrites = () => {
  const write = backend.transaction.bind(backend)
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const spy = vi
    .spyOn(backend, "transaction")
    .mockImplementation(async (work) => {
      await held
      return write(work)
    })
  return () => {
    spy.mockRestore()
    release()
  }
}

beforeEach(async () => {
  backend = await openTestWorkspace(createMemoryBackend())
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await workspaceActions.applySyncResults(
    [makeSynced("a", "A", [algo])],
    "2026-01-01T00:00:00.000Z",
  )
  for (const text of ["Un", "Deux", "Trois"])
    await workspaceActions.addTask({ ...algo, calendarId: "none" }, text)
  renderWithProviders(<TasksStory now={new Date("2026-12-14T00:00:00.000Z")} />)
  await userEvent.click(await button("Algo TD 14"))
  await button("Monter : Trois")
  heard = []
  observer = new MutationObserver(() => {
    const said = screen.queryByText(/ : place \d sur \d$/)?.textContent
    if (said && said !== heard.at(-1)) heard.push(said)
  })
  observer.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
  })
  return () => observer.disconnect()
})

describe("a task that moves", () => {
  it("says its place once, when it is saved", async () => {
    const release = holdWrites()
    await press("Monter : Trois")
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(heard).toEqual([])

    act(release)
    await waitFor(() => expect(textsOf()).toEqual(["Un", "Trois", "Deux"]))
    await waitFor(() => expect(heard).toEqual(["Trois : place 2 sur 3"]))
  })

  it("says no place when the move is not saved", async () => {
    const spy = vi
      .spyOn(backend, "transaction")
      .mockRejectedValue(new Error("no write"))
    await press("Monter : Trois")
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(textsOf()).toEqual(["Un", "Deux", "Trois"])
    expect(heard).toEqual([])
    spy.mockRestore()

    await press("Monter : Trois")
    await waitFor(() => expect(heard).toEqual(["Trois : place 2 sur 3"]))
  })

  it("says nothing more when another task comes later", async () => {
    await press("Monter : Trois")
    await waitFor(() => expect(heard).toEqual(["Trois : place 2 sur 3"]))
    await act(() =>
      workspaceActions.addTask({ ...algo, calendarId: "none" }, "Quatre"),
    )
    await waitFor(() => expect(textsOf()).toHaveLength(4))
    expect(heard).toEqual(["Trois : place 2 sur 3"])
  })
})
