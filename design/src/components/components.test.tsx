import { type CssVarsTheme, ThemeProvider } from "@mui/material/styles"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { theme } from "../theme"
import {
  AppButton,
  BrandMark,
  EmptyState,
  EventColorChip,
  EventTilePreview,
  PageHeader,
  ResponsiveSheet,
  StatusBadge,
} from "."

const renderWithTheme = (ui: ReactNode) =>
  render(
    <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      {ui}
    </ThemeProvider>,
  )

describe("createTimeCalendarTheme", () => {
  it("emits the tc-prefixed CSS variables for both schemes", () => {
    expect(theme.vars?.palette.accent.default).toBe(
      "var(--tc-palette-accent-default, #C81E42)",
    )
    const { colorSchemes } = theme as unknown as CssVarsTheme
    expect(colorSchemes.dark?.palette.accent.default).toBe("#FA5776")
    expect(theme.components?.MuiButtonBase?.defaultProps?.disableRipple).toBe(
      true,
    )
    expect(theme.typography.button.textTransform).toBe("none")
  })
})

describe("design components", () => {
  it("names the brand mark when only the glyph shows", () => {
    renderWithTheme(<BrandMark glyphOnly />)
    expect(screen.getByRole("img", { name: "TimeCalendar" })).toBeVisible()
  })

  it("renders a page header as the page's h1", () => {
    renderWithTheme(
      <PageHeader title="Aide et support" description="Introduction" />,
    )
    expect(
      screen.getByRole("heading", { level: 1, name: "Aide et support" }),
    ).toBeVisible()
  })

  it("renders an empty state with its action", async () => {
    const onClick = vi.fn()
    renderWithTheme(
      <EmptyState
        title="Aucun établissement trouvé"
        action={<AppButton onClick={onClick}>Voir tout</AppButton>}
      />,
    )
    await userEvent.click(screen.getByRole("button", { name: "Voir tout" }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it("labels a course tile with its title, time and room", () => {
    renderWithTheme(
      <EventTilePreview
        title="Algorithmique"
        time="08:30 – 10:00"
        location="B204"
        color="#2196F3"
      />,
    )
    expect(
      screen.getByRole("article", {
        name: "Algorithmique, 08:30 – 10:00, B204",
      }),
    ).toBeVisible()
  })

  it("renders badges and event chips with their labels", () => {
    renderWithTheme(
      <>
        <StatusBadge tone="success" label="Synchronisé" />
        <EventColorChip label="Physique" color="#4CAF50" />
      </>,
    )
    expect(screen.getByText("Synchronisé")).toBeVisible()
    expect(screen.getByText("Physique")).toBeVisible()
  })

  it("closes the responsive sheet from its close button", async () => {
    const onClose = vi.fn()
    renderWithTheme(
      <ResponsiveSheet open onClose={onClose} title="Erreur d’importation">
        Réessayez.
      </ResponsiveSheet>,
    )
    expect(
      screen.getByRole("dialog", { name: "Erreur d’importation" }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
