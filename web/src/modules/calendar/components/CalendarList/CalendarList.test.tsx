import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { useWorkspaceStore } from "../../store/calendarStore"
import { EMPTY_WORKSPACE } from "../../store/workspaceReducers"
import { CalendarList } from "./CalendarList"

const addCalendar = () =>
  useWorkspaceStore
    .getState()
    .actions.addCalendar({ token: "token-one", name: "L3 Info" })

const renderList = () => {
  renderWithProviders(
    <CalendarList
      calendars={useWorkspaceStore.getState().calendars}
      onAdd={vi.fn()}
    />,
  )
  return userEvent.setup()
}

beforeEach(() => {
  localStorage.clear()
  useWorkspaceStore.setState(EMPTY_WORKSPACE)
})

describe("CalendarList", () => {
  it("renames a calendar, refusing a blank name", async () => {
    const calendar = addCalendar()
    const user = renderList()

    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))
    await user.click(screen.getByRole("menuitem", { name: "Renommer" }))
    const field = await screen.findByRole("textbox", { name: "Nom" })
    await user.clear(field)
    await user.type(field, "   ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(
      await screen.findByText("Donnez un nom à ce calendrier."),
    ).toBeInTheDocument()

    await user.clear(field)
    await user.type(field, "  Master 1  ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() =>
      expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
        id: calendar.id,
        name: "Master 1",
      }),
    )
  })

  it("toggles a calendar's visibility", async () => {
    addCalendar()
    const user = renderList()

    await user.click(screen.getByRole("checkbox", { name: "Afficher L3 Info" }))

    expect(useWorkspaceStore.getState().calendars[0]?.visible).toBe(false)
  })
})
