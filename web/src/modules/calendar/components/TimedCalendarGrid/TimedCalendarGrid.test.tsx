import { act, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "@/lib/i18n"
import { renderWithProviders } from "@/test/render"
import { storyEvent } from "../storyFixtures"
import { TimedCalendarGrid } from "./TimedCalendarGrid"

/** What the browser has not told yet, in the order of the observers. */
let waiting: (() => void)[] = []

beforeEach(() => {
  waiting = []
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly told: () => void) {}
      observe() {
        waiting.push(this.told)
      }
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await act(() => i18n.changeLanguage("fr"))
})

const event = storyEvent({ title: "Réseaux" })
const open = () =>
  renderWithProviders(
    <TimedCalendarGrid
      events={[event]}
      view="week"
      anchorDate={new Date(event.start)}
      displayTimeZone="local"
      onSelectEvent={() => {}}
    />,
  )

describe("the timed grid", () => {
  it("shows no class before the sizes of the hours are known", async () => {
    open()
    const title = await screen.findByText("Réseaux")
    expect(title).not.toBeVisible()
    act(() => {
      for (const tell of waiting) tell()
    })
    expect(title).toBeVisible()
  })

  it("names its hours in the language of the page", async () => {
    await act(() => i18n.changeLanguage("en"))
    open()
    expect(await screen.findByText("Times")).toBeInTheDocument()
    expect(screen.queryByText("Timed")).toBeNull()
  })
})
