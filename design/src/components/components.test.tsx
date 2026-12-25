import { type CssVarsTheme, ThemeProvider } from "@mui/material/styles"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { type ComponentProps, type ReactNode, useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { theme } from "../theme"
import {
  AppButton,
  BrandMark,
  ChoiceRows,
  ColorSwatches,
  EmptyState,
  EventColorChip,
  EventTilePreview,
  PageHeader,
  ResponsiveSheet,
  SegmentedControl,
  SheetAnswers,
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
    expect(colorSchemes.dark?.palette.accent.default).toBe("#DB2F53")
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
        <StatusBadge tone="success" label="À jour" />
        <EventColorChip label="Physique" color="#4CAF50" />
      </>,
    )
    expect(screen.getByText("À jour")).toBeVisible()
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

const COLORS = [
  { value: "#C62828", label: "Rouge" },
  { value: "#2E7D32", label: "Vert" },
  { value: "#283593", label: "Indigo" },
]

describe("ColorSwatches", () => {
  const renderColors = ({
    first = "#2e7d32",
    ...props
  }: Partial<ComponentProps<typeof ColorSwatches>> & {
    first?: string
  } = {}) => {
    const onChange = vi.fn()
    function Controlled() {
      const [value, setValue] = useState(first)
      return (
        <ColorSwatches
          label="Couleur"
          value={value}
          onChange={(next) => {
            setValue(next)
            onChange(next)
          }}
          colors={COLORS}
          {...props}
        />
      )
    }
    renderWithTheme(<Controlled />)
    return onChange
  }
  const color = (name: string) => screen.getByRole("radio", { name })

  it("is one choice, whatever the case of its value", () => {
    renderColors()
    expect(screen.getByRole("radiogroup", { name: "Couleur" })).toBeVisible()
    expect(color("Vert")).toBeChecked()
    expect(color("Rouge")).not.toBeChecked()
  })

  it("has one stop for Tab, then the arrows pick, from end to end", async () => {
    const onChange = renderColors()
    await userEvent.tab()
    expect(color("Vert")).toHaveFocus()
    await userEvent.keyboard("{ArrowDown}")
    expect(color("Indigo")).toHaveFocus()
    expect(onChange).toHaveBeenLastCalledWith("#283593")
    await userEvent.keyboard("{ArrowRight}")
    expect(color("Rouge")).toHaveFocus()
    expect(onChange).toHaveBeenLastCalledWith("#C62828")
    await userEvent.tab()
    expect(document.body).toHaveFocus()
  })

  it("keeps the first colour when it is not one of them", async () => {
    const onChange = renderColors({ first: "#123456" })
    expect(color("Couleur actuelle")).toBeChecked()
    await userEvent.tab()
    expect(color("Couleur actuelle")).toHaveFocus()
    await userEvent.keyboard("{ArrowRight}")
    expect(color("Rouge")).toBeChecked()
    await userEvent.keyboard("{ArrowLeft}")
    expect(color("Couleur actuelle")).toBeChecked()
    expect(onChange).toHaveBeenLastCalledWith("#123456")
  })

  it("can be reached when no colour is picked", async () => {
    renderColors({ value: "" })
    await userEvent.tab()
    expect(color("Rouge")).toHaveFocus()
    expect(color("Rouge")).not.toBeChecked()
  })

  it("does nothing when it is disabled", () => {
    renderColors({ disabled: true })
    expect(color("Rouge")).toBeDisabled()
    expect(screen.getByRole("radiogroup")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })
})

describe("ChoiceRows", () => {
  it("names an answer by its label, described by its hint", async () => {
    const onChange = vi.fn()
    const onEnter = vi.fn()
    renderWithTheme(
      <>
        <p id="question">Quel groupe garder ?</p>
        <ChoiceRows
          labelledBy="question"
          value="td2"
          onChange={onChange}
          onEnter={onEnter}
          autoFocus
          choices={[
            { value: "td1", label: "Groupe TD 1", hint: ["24 cours", "Lundi"] },
            { value: "td2", label: "Groupe TD 2" },
          ]}
        />
      </>,
    )
    const first = screen.getByRole("radio", { name: "Groupe TD 1" })
    expect(first).toHaveAccessibleDescription("24 cours Lundi")
    expect(screen.getByRole("radio", { name: "Groupe TD 2" })).toHaveFocus()
    await userEvent.click(screen.getByText("Lundi"))
    expect(onChange).toHaveBeenLastCalledWith("td1")
    await userEvent.keyboard("{Enter}")
    expect(onEnter).toHaveBeenCalledOnce()
  })
})

describe("SegmentedControl", () => {
  it("always keeps one choice", async () => {
    const onChange = vi.fn()
    renderWithTheme(
      <SegmentedControl
        label="Vue"
        value="week"
        onChange={onChange}
        options={[
          { value: "week", label: "Semaine", shortcut: "W" },
          { value: "day", label: "Jour" },
        ]}
      />,
    )
    const week = screen.getByRole("button", { name: "Semaine", pressed: true })
    expect(week).toHaveAttribute("aria-keyshortcuts", "W")
    await userEvent.click(week)
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Jour" }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith("day")
  })
})

describe("SheetAnswers", () => {
  const names = () =>
    screen.getAllByRole("button").map((button) => button.textContent)

  it("puts cancel before one action, and after several", () => {
    const cancel = <AppButton variant="text">Annuler</AppButton>
    const { unmount } = renderWithTheme(
      <SheetAnswers cancel={cancel}>
        {false}
        <AppButton>Supprimer</AppButton>
      </SheetAnswers>,
    )
    expect(names()).toEqual(["Annuler", "Supprimer"])
    unmount()
    renderWithTheme(
      <SheetAnswers cancel={cancel}>
        <AppButton>Masquer</AppButton>
        <AppButton>Supprimer</AppButton>
      </SheetAnswers>,
    )
    expect(names()).toEqual(["Masquer", "Supprimer", "Annuler"])
  })
})

describe("ResponsiveSheet on a phone", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** jsdom has neither media queries nor a visual viewport. */
  const onPhone = () => {
    const queries = new Set<EventTarget & { matches: boolean }>()
    const viewport = Object.assign(new EventTarget(), {
      height: 800,
      offsetTop: 0,
      scale: 1,
    })
    vi.stubGlobal("innerHeight", 800)
    vi.stubGlobal("visualViewport", viewport)
    let isPhone = true
    vi.stubGlobal("matchMedia", (media: string) => {
      const isWidth = media.includes("max-width")
      const query = Object.assign(new EventTarget(), {
        media,
        matches: isWidth && isPhone,
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })
      if (isWidth) queries.add(query)
      return query
    })
    return {
      resize: (change: Partial<typeof viewport>) =>
        act(() => {
          Object.assign(viewport, change)
          viewport.dispatchEvent(new Event("resize"))
        }),
      turn: () =>
        act(() => {
          isPhone = !isPhone
          for (const query of queries) {
            query.matches = isPhone
            query.dispatchEvent(new Event("change"))
          }
        }),
    }
  }

  it("keeps what is typed, and the focus, when the phone is turned", async () => {
    const { turn } = onPhone()
    const sheet = (open: boolean) => (
      <ThemeProvider theme={theme}>
        <ResponsiveSheet open={open} onClose={vi.fn()} title="Matière">
          <input aria-label="Nom" />
        </ResponsiveSheet>
      </ThemeProvider>
    )
    const { rerender } = render(sheet(true))
    await userEvent.type(screen.getByRole("textbox"), "Maths L3")
    expect(screen.getByTestId("sheet-handle")).toBeInTheDocument()
    turn()
    expect(screen.queryByTestId("sheet-handle")).toBeNull()
    expect(screen.getByRole("textbox")).toHaveValue("Maths L3")
    expect(screen.getByRole("textbox")).toHaveFocus()
    turn()
    expect(screen.getByRole("textbox")).toHaveValue("Maths L3")
    turn()
    // It came as a sheet of a phone, and leaves as a dialog.
    rerender(sheet(false))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("goes over the keyboard, and back down", () => {
    const { resize } = onPhone()
    renderWithTheme(
      <ResponsiveSheet open onClose={vi.fn()} title="Renommer">
        Contenu
      </ResponsiveSheet>,
    )
    const sheet = screen.getByRole("dialog", { name: "Renommer" })
    expect(sheet).toHaveStyle({ bottom: "0px" })
    resize({ height: 480, offsetTop: 20 })
    expect(sheet).toHaveStyle({ bottom: "300px" })
    // The bar of the browser, then a page that is zoomed in.
    resize({ height: 740, offsetTop: 0 })
    expect(sheet).toHaveStyle({ bottom: "0px" })
    resize({ height: 400, scale: 2 })
    expect(sheet).toHaveStyle({ bottom: "0px" })
  })

  it("describes itself with its subtitle", () => {
    onPhone()
    renderWithTheme(
      <ResponsiveSheet open onClose={vi.fn()} title="Page" subtitle="Algèbre">
        Contenu
      </ResponsiveSheet>,
    )
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Algèbre")
  })
})
