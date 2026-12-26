import { ThemeProvider } from "@mui/material/styles"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { theme } from "@timecalendar/design/theme"
import { SessionScopeDialogUI } from "./SessionScopeDialogUI"

const renderDialog = (open = true) => {
  const onCancel = vi.fn()
  const onConfirm = vi.fn()
  const ui = (isOpen: boolean) => (
    <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      <SessionScopeDialogUI
        open={isOpen}
        title="Marquer comme examen"
        confirmLabel="Marquer"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </ThemeProvider>
  )
  const view = render(ui(open))
  return {
    onCancel,
    onConfirm,
    reopen: () => {
      view.rerender(ui(false))
      view.rerender(ui(true))
    },
  }
}

describe("SessionScopeDialogUI", () => {
  it("is titled by the action and focuses the pre-selected session", () => {
    renderDialog()
    expect(
      screen.getByRole("dialog", { name: "Marquer comme examen" }),
    ).toBeInTheDocument()
    const thisSession = screen.getByRole("radio", { name: "Cette séance" })
    expect(thisSession).toBeChecked()
    expect(thisSession).toHaveFocus()
  })

  it("confirms the chosen scope with its verb", async () => {
    const { onConfirm } = renderDialog()
    await userEvent.click(
      screen.getByRole("radio", { name: "Toutes les séances" }),
    )
    await userEvent.click(screen.getByRole("button", { name: "Marquer" }))
    expect(onConfirm).toHaveBeenCalledWith("subject")
  })

  it("confirms with Enter and cancels with Escape", async () => {
    const { onConfirm, onCancel } = renderDialog()
    await userEvent.keyboard("{Enter}")
    expect(onConfirm).toHaveBeenCalledWith("occurrence")
    await userEvent.keyboard("{Escape}")
    expect(onCancel).toHaveBeenCalled()
  })

  it("selects this session again on every opening", async () => {
    const { reopen } = renderDialog()
    await userEvent.click(
      screen.getByRole("radio", { name: "Toutes les séances" }),
    )
    reopen()
    expect(
      await screen.findByRole("radio", { name: "Cette séance" }),
    ).toBeChecked()
  })
})
