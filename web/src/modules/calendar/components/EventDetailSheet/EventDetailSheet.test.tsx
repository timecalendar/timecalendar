import { ThemeProvider } from "@mui/material/styles"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { theme } from "@timecalendar/design/theme"
import type { WorkspaceEvent } from "../../types"
import { storyEvent } from "../storyFixtures"
import { EventDetailSheet } from "./EventDetailSheet"

const examResolution = {
  isExam: false,
  autoDetected: false,
} as unknown as WorkspaceEvent["examResolution"]

const renderSheet = (
  event: WorkspaceEvent,
  props: { editable?: boolean; withCustomize?: boolean } = {},
) => {
  const onCustomizeSubject = vi.fn()
  render(
    <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      <EventDetailSheet
        event={event}
        open
        onClose={vi.fn()}
        editable={props.editable ?? true}
        onCustomizeSubject={
          (props.withCustomize ?? true) ? onCustomizeSubject : undefined
        }
      />
    </ThemeProvider>,
  )
  return { onCustomizeSubject }
}

const openOptions = async () => {
  await userEvent.click(
    screen.getByRole("button", { name: "Options du cours" }),
  )
  return screen.getAllByRole("menuitem").map((item) => item.textContent ?? "")
}

describe("EventDetailSheet", () => {
  it("keeps Customize subject out of the body and lists it first in the menu", async () => {
    const event = storyEvent({ examResolution })
    const { onCustomizeSubject } = renderSheet(event)
    const dialog = screen.getByRole("dialog")
    expect(
      within(dialog).queryByRole("button", {
        name: /Personnaliser la matière/,
      }),
    ).toBeNull()
    expect(within(dialog).queryByText("Note de matière")).toBeNull()

    expect(await openOptions()).toEqual([
      "Personnaliser la matière",
      "Marquer comme examen",
    ])
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Personnaliser la matière" }),
    )
    expect(onCustomizeSubject).toHaveBeenCalledWith(event)
  })

  it("shows a saved subject note that opens the subject editor", async () => {
    const { onCustomizeSubject } = renderSheet(
      storyEvent({ subjectNote: "Code Moodle : ALG3", isCustomized: true }),
    )
    expect(screen.getByText("Note de matière")).toBeInTheDocument()
    await userEvent.click(screen.getByText("Code Moodle : ALG3"))
    expect(onCustomizeSubject).toHaveBeenCalledTimes(1)
    await userEvent.click(
      screen.getByRole("button", { name: "Modifier la note" }),
    )
    expect(onCustomizeSubject).toHaveBeenCalledTimes(2)
  })

  it("cuts a very long title and a very long tag", () => {
    const title = `${"Droit ".repeat(50)}Jury`
    const shown = `${title.slice(0, 299)}…`
    renderSheet(
      storyEvent({
        title: shown,
        originalTitle: title,
        tags: [{ name: "G".repeat(70), color: "#0EA5E9" }],
      }),
    )
    expect(screen.getAllByText(shown)).toHaveLength(1)
    expect(screen.queryByText(title)).toBeNull()
    expect(screen.getByText(`${"G".repeat(59)}…`)).toBeInTheDocument()
  })

  it("hides a blank subject note", () => {
    renderSheet(storyEvent({ subjectNote: "   " }))
    expect(screen.queryByText("Note de matière")).toBeNull()
  })

  it("offers no Customize subject for an untitled course", async () => {
    renderSheet(storyEvent({ title: "  ", examResolution }))
    expect(await openOptions()).toEqual(["Marquer comme examen"])
  })

  it("shows no options menu on a read-only sheet", () => {
    renderSheet(storyEvent({ examResolution }), { editable: false })
    expect(
      screen.queryByRole("button", { name: "Options du cours" }),
    ).toBeNull()
  })
})
