import { ThemeProvider } from "@mui/material/styles"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { theme } from "../../theme"
import { ThemeModeToggle } from "./ThemeModeToggle"

const renderToggle = (props?: Parameters<typeof ThemeModeToggle>[0]) =>
  render(
    <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      <ThemeModeToggle {...props} />
    </ThemeProvider>,
  )

describe("ThemeModeToggle", () => {
  it("opens the lazy-loaded menu on click and switches theme mode", async () => {
    const user = userEvent.setup()
    renderToggle()

    const button = screen.getByRole("button", { name: /Thème/ })
    expect(button).toHaveAttribute("aria-haspopup", "menu")
    expect(button).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()

    await user.click(button)

    const menu = await screen.findByRole("menu")
    expect(menu).toBeVisible()
    expect(button).toHaveAttribute("aria-expanded", "true")

    const darkOption = screen.getByRole("menuitemradio", { name: "Sombre" })
    expect(darkOption).toHaveAttribute("aria-checked", "false")
    await user.click(darkOption)

    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    })
    expect(button).toHaveAttribute("aria-expanded", "false")
    expect(button).toHaveAccessibleName(/Sombre/)
  })
})
