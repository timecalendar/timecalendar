import { type CssVarsTheme, ThemeProvider } from "@mui/material/styles"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { type ComponentProps, type ReactNode, useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { theme } from "../theme"
import {
  AppButton,
  BrandMark,
  ChoiceRows,
  ColorSwatches,
  DateField,
  EmptyState,
  EventColorChip,
  EventTilePreview,
  NumberStepper,
  PageHeader,
  ResponsiveSheet,
  SegmentedControl,
  SheetAnswers,
  StatusBadge,
  TitleField,
  WeekdayPicker,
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

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** jsdom has no media queries. */
const onPhone = () => {
  const queries = new Set<EventTarget & { matches: boolean }>()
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

describe("ResponsiveSheet on a phone", () => {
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

describe("The title and the answers of a ResponsiveSheet", () => {
  /** A phone of 714 px, with a long form in the sheet. */
  const openSheet = (
    viewport: (EventTarget & Partial<VisualViewport>) | null,
  ) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    vi.stubGlobal("visualViewport", viewport)
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
      function (this: Element) {
        if (this === document.documentElement) return 714
        if (this.matches("[role=dialog]")) return 642
        return this.querySelector("input") ? 900 : 68
      },
    )
    renderWithTheme(
      <ResponsiveSheet
        open
        onClose={vi.fn()}
        title="Matière"
        actions={<AppButton>Enregistrer</AppButton>}
      >
        <input aria-label="Nom" />
      </ResponsiveSheet>,
    )
    const [head, , foot] = screen.getByRole("dialog").children
    return () => [head, foot].map((part) => getComputedStyle(part!).position)
  }
  const phoneViewport = () =>
    Object.assign(new EventTarget(), { height: 714, scale: 1 })
  const resize = (
    viewport: ReturnType<typeof phoneViewport>,
    change: { height: number; scale?: number },
  ) =>
    act(() => {
      Object.assign(viewport, change)
      viewport.dispatchEvent(new Event("resize"))
    })

  it("keeps only the title in view while a keyboard is open", () => {
    const viewport = phoneViewport()
    const places = openSheet(viewport)
    const field = screen.getByRole("textbox")
    field.focus()
    expect(places()).toEqual(["sticky", "sticky"])
    resize(viewport, { height: 384 })
    expect(places()).toEqual(["sticky", "static"])
    // Android closes the keyboard, and the field keeps the focus.
    resize(viewport, { height: 714 })
    expect(field).toHaveFocus()
    expect(places()).toEqual(["sticky", "sticky"])
  })

  it.each([
    { what: "a page that is zoomed in", height: 357, scale: 2 },
    { what: "the bars of a browser", height: 610, scale: 1 },
  ])("does not take $what for a keyboard", ({ height, scale }) => {
    const viewport = phoneViewport()
    const places = openSheet(viewport)
    resize(viewport, { height, scale })
    expect(places()).toEqual(["sticky", "sticky"])
  })

  it("keeps both where the browser says nothing of its viewport", () => {
    expect(openSheet(null)()).toEqual(["sticky", "sticky"])
  })
})

describe("DateField", () => {
  const renderField = (value: string) => {
    const onChange = vi.fn()
    renderWithTheme(
      <DateField
        label="Date"
        aria-label="Date de début"
        aria-describedby="error"
        value={value}
        onChange={onChange}
      />,
    )
    return { onChange, field: screen.getByLabelText("Date de début") }
  }

  it("keeps the field of the browser, and reads the day of the week with it", () => {
    const { onChange, field } = renderField("2026-10-15")
    expect(field).toHaveAttribute("type", "date")
    expect(field).toHaveValue("2026-10-15")
    // Nothing that is typed is offered to the next student.
    expect(field).toHaveAttribute("autocomplete", "off")
    expect(field).toHaveAccessibleDescription("jeu. 15 oct. 2026")
    fireEvent.change(field, { target: { value: "2026-10-16" } })
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-10-16")
  })

  it("has no words while it is empty", () => {
    const { field } = renderField("")
    expect(field).toHaveAttribute("aria-describedby", "error")
  })
})

describe("TitleField", () => {
  it("has a label of its own, and its error with it", () => {
    renderWithTheme(
      <TitleField
        label="Titre"
        value="Basket"
        onChange={vi.fn()}
        color="#009688"
        error="Un titre est requis."
      />,
    )
    const field = screen.getByLabelText("Titre")
    expect(field).toHaveValue("Basket")
    expect(field).toHaveAccessibleName("Titre")
    expect(field).toHaveAccessibleDescription("Un titre est requis.")
    expect(field).toBeInvalid()
    expect(field).toHaveAttribute("autocomplete", "off")
  })
})

/** Gives its value back to what is tested, as a form does. */
const renderControlled = <Value,>(
  first: Value,
  ui: (value: Value, onChange: (next: Value) => void) => ReactNode,
) => {
  const onChange = vi.fn<(next: Value) => void>()
  const inTheme = (value: Value): ReactNode => (
    <ThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      {ui(value, onChange)}
    </ThemeProvider>
  )
  const { rerender } = render(inTheme(first))
  onChange.mockImplementation((next) => rerender(inTheme(next)))
  return onChange
}

describe("NumberStepper", () => {
  const renderStepper = (onSubmit = vi.fn()) =>
    renderControlled(10, (value, onChange) => (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <NumberStepper
          aria-label="Nombre de fois"
          value={value}
          min={1}
          max={365}
          unit={() => "fois"}
          onChange={onChange}
        />
        <button type="submit">Enregistrer</button>
      </form>
    ))
  const field = () => screen.getByLabelText("Nombre de fois")

  it("only gives whole numbers between its limits", async () => {
    const onChange = renderStepper()
    expect(field()).toHaveAccessibleDescription("fois")
    await userEvent.click(field())
    await userEvent.keyboard("0")
    expect(field()).toHaveValue("0")
    await userEvent.keyboard("{Backspace}-5,2x0")
    expect(field()).toHaveValue("365")
    expect(onChange.mock.calls).toEqual([[5], [52], [365]])
    await userEvent.keyboard("{ArrowUp}{PageUp}")
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it("shows its number again before the form is sent", async () => {
    const onSubmit = vi.fn()
    renderStepper(onSubmit)
    await userEvent.click(field())
    await userEvent.keyboard("{Backspace}{Enter}")
    expect(field()).toHaveValue("10")
    expect(onSubmit).not.toHaveBeenCalled()
    await userEvent.keyboard("{Enter}")
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it("says the word of the new number, and not of the one before", async () => {
    renderControlled(2, (value, onChange) => (
      <NumberStepper
        aria-label="Number of times"
        value={value}
        min={1}
        max={365}
        unit={(count) => (count === 1 ? "time" : "times")}
        onChange={onChange}
      />
    ))
    await userEvent.click(screen.getByLabelText("Number of times"))
    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("status")).toHaveTextContent(/^1 time$/)
    await userEvent.keyboard("{ArrowUp}")
    expect(screen.getByRole("status")).toHaveTextContent(/^2 times$/)
  })

  it("says the number that a key or a button gave, and not what is typed", async () => {
    renderStepper()
    await userEvent.click(field())
    await userEvent.keyboard("20")
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("status")).toHaveTextContent("19 fois")
    await userEvent.click(screen.getByRole("button", { name: "Augmenter" }))
    expect(screen.getByRole("status")).toHaveTextContent("20 fois")
    expect(field()).toHaveFocus()
  })
})

describe("WeekdayPicker", () => {
  it("gives the days in the order of the week, and keeps one", async () => {
    const onChange = renderControlled<readonly number[]>([4], (value, set) => (
      <WeekdayPicker labelledBy="days" value={value} onChange={set} />
    ))
    expect(screen.getAllByRole("button").map((day) => day.textContent)).toEqual(
      ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
    )
    await userEvent.click(screen.getByRole("button", { name: "Jeudi" }))
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Lundi" }))
    expect(onChange).toHaveBeenLastCalledWith([1, 4])
    expect(screen.getByRole("button", { name: "Jeudi" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })
})
