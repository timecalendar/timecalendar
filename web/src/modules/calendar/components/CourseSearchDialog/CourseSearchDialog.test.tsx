import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { makeEventData } from "../../testing/workspace"
import type { WorkspaceEvent } from "../../types"
import { CourseSearchDialog } from "./CourseSearchDialog"

vi.setConfig({ testTimeout: 30_000 })

const NOW = new Date("2026-09-01T00:00:00.000Z")
const DAY = 86_400_000

/** One session a day, and the room is its number. */
const session = (index: number): WorkspaceEvent => {
  const start = NOW.getTime() + index * DAY + 9 * 3_600_000
  return {
    ...makeEventData({
      uid: `maths-${index}`,
      title: "Maths",
      start: new Date(start).toISOString(),
      end: new Date(start + 3_600_000).toISOString(),
      location: `Salle ${index}`,
    }),
    key: `maths-${index}`,
    calendarId: "a",
    calendarName: "A",
    calendarColor: "#0EA5E9",
  }
}
const sessions = Array.from({ length: 95 }, (_, index) => session(index + 1))

const openPicker = (events = sessions) => {
  const onPick = vi.fn()
  renderWithProviders(
    <CourseSearchDialog
      open
      onClose={() => {}}
      events={events}
      now={NOW}
      onPick={onPick}
      label="Choisir un cours"
    />,
  )
  return onPick
}
const field = () => screen.getByRole("combobox")
const rooms = () =>
  within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .map(({ textContent }) => /Salle \d+/.exec(textContent)?.[0])
const roomsUpTo = (last: number) =>
  Array.from({ length: last }, (_, index) => `Salle ${index + 1}`)
const activeRoom = () =>
  /Salle \d+/.exec(
    document.getElementById(field().getAttribute("aria-activedescendant")!)!
      .textContent,
  )?.[0]
const more = () => screen.queryByRole("button", { name: "Afficher plus" })

describe("the list of classes to choose from", () => {
  it("starts short, and shows more until the last session", async () => {
    const onPick = openPicker()
    expect(rooms()).toEqual(roomsUpTo(40))

    await userEvent.click(more()!)
    expect(rooms()).toEqual(roomsUpTo(80))
    expect(activeRoom()).toBe("Salle 41")
    expect(field()).toHaveFocus()

    await userEvent.click(more()!)
    expect(rooms()).toEqual(roomsUpTo(95))
    expect(more()).toBeNull()

    await userEvent.click(screen.getByText(/Salle 95/))
    expect(onPick).toHaveBeenCalledExactlyOnceWith(sessions[94])
  })

  it("reaches every session of the class that is searched", async () => {
    const onPick = openPicker()
    await userEvent.type(field(), "maths")
    expect(rooms()).toEqual(roomsUpTo(4))
    await userEvent.click(more()!)
    await userEvent.click(more()!)
    await userEvent.click(more()!)
    expect(rooms()).toEqual(roomsUpTo(95))
    await userEvent.click(screen.getByText(/Salle 95/))
    expect(onPick).toHaveBeenCalledExactlyOnceWith(sessions[94])
  })

  it("goes on with the arrow at the end of the list", async () => {
    const onPick = openPicker()
    await userEvent.keyboard("{Control>}{End}{/Control}")
    expect(activeRoom()).toBe("Salle 40")
    await userEvent.keyboard("{ArrowDown}")
    expect(rooms()).toEqual(roomsUpTo(80))
    expect(activeRoom()).toBe("Salle 41")
    await userEvent.keyboard("{Enter}")
    expect(onPick).toHaveBeenCalledExactlyOnceWith(sessions[40])
  })

  it("goes back to the field after the button is pressed with the keyboard", async () => {
    openPicker(sessions.slice(0, 45))
    act(() => more()!.focus())
    await userEvent.keyboard("{Enter}")
    expect(more()).toBeNull()
    expect(field()).toHaveFocus()
    expect(activeRoom()).toBe("Salle 41")
  })

  it("is short again for another search", async () => {
    openPicker()
    await userEvent.click(more()!)
    await userEvent.type(field(), "maths")
    expect(rooms()).toEqual(roomsUpTo(4))
    await userEvent.clear(field())
    expect(rooms()).toEqual(roomsUpTo(40))
    expect(activeRoom()).toBe("Salle 1")
  })

  it("has nothing more to show when all is there", () => {
    openPicker(sessions.slice(0, 40))
    expect(rooms()).toEqual(roomsUpTo(40))
    expect(more()).toBeNull()
  })
})
