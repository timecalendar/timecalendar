import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { Day } from "@timecalendar/client-core/events"
import { toast } from "sonner"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { renderWithProviders } from "@/test/render"
import { datesInRange, splitEvents } from "../../business/eventDates"
import { useWorkspaceStore } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
  storeSeries,
} from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// One date, the following ones or all of them, with the real store and the keyboard. The
// practice of 22 October is on Friday 23, and the one of 5 November is removed: 9 dates.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

let otherTab: WorkspaceBackend
const state = () => useWorkspaceStore.getState()

/** The dates that show, as "10-15 18:30 Basket". */
const dates = () => {
  const { personalEvents: rows, dateMarks: marks } = state()
  const events = { ...splitEvents({ rows, marks }, ""), tasksOf: () => [] }
  const range = { start: new Date("2026-01-01"), end: new Date("2027-12-31") }
  return datesInRange(events, range).map(({ start, title }) => {
    const [day, hour] = new Date(start)
      .toLocaleString("sv-SE", { timeZone: "Europe/Paris" })
      .split(" ")
    return `${day!.slice(5)} ${hour!.slice(0, 5)} ${title}`
  })
}
const ALL = [
  "10-15 18:30 Basket",
  "10-23 18:30 Basket",
  "10-29 18:30 Basket",
  "11-12 18:30 Basket",
  "11-19 18:30 Basket",
  "11-26 18:30 Basket",
  "12-03 18:30 Basket",
  "12-10 18:30 Basket",
  "12-17 18:30 Basket",
]
const without = (...days: string[]) =>
  ALL.filter((date) => !days.some((day) => date.startsWith(day)))

const button = (name: string | RegExp) => screen.findByRole("button", { name })
const click = async (name: string | RegExp) =>
  userEvent.click(await button(name))
const answers = () =>
  screen.getAllByRole("radio").map((radio) => {
    const hint = document.getElementById(
      radio.getAttribute("aria-describedby") ?? "",
    )
    return `${radio.getAttribute("aria-label")}: ${hint?.textContent}`
  })
const pick = (name: string) =>
  userEvent.click(screen.getByRole("radio", { name }))
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

const open = async (day: Day, tile: string) => {
  renderWithProviders(<SeriesPage day={day} />)
  await userEvent.click(tileOn(tile))
  return screen.findByRole("dialog")
}
const openThe29th = () => open("2026-10-26", "Jeudi 29 octobre")
const undo = async (message: string) => {
  const notice = (await screen.findByText(message)).closest("li")
  if (!notice) throw new Error("The message has no button")
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}
const addTasks = (...tasks: (readonly [owner: string, text: string])[]) =>
  act(() =>
    writeWorkspace(otherTab, async (tx) => {
      for (const [owner, text] of tasks)
        await tx.add("tasks", {
          id: text,
          owner,
          text,
          done: false,
          position: text,
        })
    }),
  )

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-21T08:00:00Z"))
  otherTab = await openTestWorkspace()
  await act(() =>
    storeSeries(otherTab, {
      rows: [BASKET, ON_FRIDAY],
      marks: [hideDate("2026-11-05")],
    }),
  )
  return () => vi.useRealTimers()
})

describe("the deletion of a date", () => {
  it("asks which ones, and says what each answer is about", async () => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByText("Supprimer « Basket » ?")
    expect(answers()).toEqual([
      "Cet événement: Jeu. 29 octobre 2026",
      "Cet événement et les suivants: Du 29 oct. au 17 déc. 2026 7 événements",
      "Tous les événements: Du 15 oct. au 17 déc. 2026 9 événements, dont 1 passé",
    ])
    expect(screen.getByRole("radio", { name: "Cet événement" })).toHaveFocus()
    expect(await button("Supprimer")).toBeVisible()
    await pick("Tous les événements")
    expect(await button("Supprimer 9 événements")).toBeVisible()
    expect(dates()).toEqual(ALL)
  })

  it("takes the open one away with Enter, and its undo brings it back", async () => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await userEvent.keyboard("{Enter}")
    await isClosed()
    expect(dates()).toEqual(without("10-29"))
    await undo("Événement supprimé")
    await waitFor(() => expect(dates()).toEqual(ALL))
    expect(state().failure).toBeNull()
  })

  it("says how many tasks go with an answer, and brings them back", async () => {
    await addTasks([BASKET.id, "Chaussures"], [ON_FRIDAY.id, "Gourde"])
    await open("2026-10-19", "Vendredi 23 octobre")
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    const said = () =>
      within(screen.getByRole("dialog")).getByText(/supprimées?\.$/)
    expect(said()).toHaveTextContent("1 tâche sera aussi supprimée.")
    expect(said().closest("[role=status]")).not.toBeNull()
    await pick("Tous les événements")
    expect(said()).toHaveTextContent("2 tâches seront aussi supprimées.")
    await click("Supprimer 9 événements")
    await isClosed()
    expect(dates()).toEqual([])
    expect(state().tasks).toEqual([])
    await undo("Événements supprimés")
    await waitFor(() => expect(dates()).toEqual(ALL))
    await waitFor(() =>
      expect(
        state()
          .tasks.map(({ text }) => text)
          .toSorted(),
      ).toEqual(["Chaussures", "Gourde"]),
    )
  })

  it("takes the following ones away with the arrows and Enter", async () => {
    await openThe29th()
    ;(await button("Supprimer")).focus()
    await userEvent.keyboard("{Enter}")
    await screen.findByRole("radio", { name: "Cet événement" })
    await userEvent.keyboard("{ArrowDown}{Enter}")
    await isClosed()
    expect(dates()).toEqual(ALL.slice(0, 2))
    await undo("Événements supprimés")
    await waitFor(() => expect(dates()).toEqual(ALL))
  })

  it("writes once for two presses", async () => {
    const written = vi.spyOn(otherTab, "transaction")
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    const before = written.mock.calls.length
    await act(async () => {
      const sure = screen.getByRole("button", { name: "Supprimer" })
      sure.click()
      sure.click()
      await Promise.resolve()
    })
    await isClosed()
    expect(written.mock.calls.length).toBe(before + 1)
    expect(dates()).toEqual(without("10-29"))
  })

  it.each([
    ["Échap", () => userEvent.keyboard("{Escape}")],
    ["Annuler", () => click("Annuler")],
    ["the cross", () => click("sheet.close")],
  ])("goes back to the details with %s", async (_name, leave) => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await leave()
    expect(await button("Supprimer")).toHaveFocus()
    expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 29 octobre/i)
    expect(screen.queryByRole("radio")).toBeNull()
    expect(dates()).toEqual(ALL)
    await userEvent.keyboard("{Escape}")
    await isClosed()
    expect(tileOn("Jeudi 29 octobre")).toHaveFocus()
  })

  it("asks nothing for the only date of a series", async () => {
    const until = "2026-10-15"
    await act(() =>
      writeWorkspace(otherTab, async (tx) => {
        await tx.remove("personalEvents", ON_FRIDAY.id)
        await tx.set("personalEvents", BASKET.id, {
          repeat: { ...BASKET.repeat, until },
        })
      }),
    )
    await open("2026-10-12", "Jeudi 15 octobre")
    await click("Supprimer")
    await isClosed()
    expect(dates()).toEqual([])
    await undo("Événement supprimé")
    await waitFor(() => expect(dates()).toEqual(["10-15 18:30 Basket"]))
  })
})

describe("the change of a date", () => {
  const field = (name: string) => screen.findByRole("textbox", { name })
  const rename = async (title: string) => {
    await click("Modifier")
    const own = await field("Titre")
    await userEvent.clear(own)
    await userEvent.type(own, title)
  }
  const details = () =>
    screen.findByRole("dialog", { name: /^(Basket|Handball)$/ })

  it("is for the open one, and the details stay on it", async () => {
    await openThe29th()
    await rename("Handball")
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    expect(screen.getByRole("radio", { name: "Cet événement" })).toHaveFocus()
    await click("Enregistrer")
    await screen.findByText("Événement modifié")
    expect(dates()).toEqual(
      ALL.map((date) =>
        date.startsWith("10-29") ? "10-29 18:30 Handball" : date,
      ),
    )
    const shown = await details()
    await waitFor(() => expect(shown).toHaveTextContent("Handball"))
    expect(shown).toHaveTextContent(/jeudi 29 octobre/i)
    expect(shown).toHaveTextContent("Modifié pour cette date")
    await undo("Événement modifié")
    await waitFor(() => expect(dates()).toEqual(ALL))
    await waitFor(() => expect(shown).toHaveTextContent("Basket"))
    expect(shown).not.toHaveTextContent("Modifié pour cette date")
  })

  it("reaches all of them, the changed one too", async () => {
    await openThe29th()
    await rename("Handball")
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await pick("Tous les événements")
    await click("Enregistrer")
    await screen.findByText("Événements modifiés")
    expect(dates()).toEqual(
      ALL.map((date) => date.replace("Basket", "Handball")),
    )
    expect(await details()).toHaveTextContent(/jeudi 29 octobre/i)
    await undo("Événements modifiés")
    await waitFor(() => expect(dates()).toEqual(ALL))
  })

  it("cuts the series for the following ones, and the details go on", async () => {
    await openThe29th()
    await rename("Handball")
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await pick("Cet événement et les suivants")
    await click("Enregistrer")
    await screen.findByText("Événements modifiés")
    expect(dates()).toEqual([
      ...ALL.slice(0, 2),
      ...ALL.slice(2).map((date) => date.replace("Basket", "Handball")),
    ])
    const shown = await details()
    await waitFor(() => expect(shown).toHaveTextContent("Handball"))
    expect(shown).toHaveTextContent(/jeudi 29 octobre/i)
    await undo("Événements modifiés")
    await waitFor(() => expect(dates()).toEqual(ALL))
  })

  it("goes back to the form with what was typed", async () => {
    await openThe29th()
    await rename("Handball")
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await userEvent.keyboard("{Escape}")
    expect(await field("Titre")).toHaveValue("Handball")
    expect(await button("Enregistrer")).toHaveFocus()
    expect(dates()).toEqual(ALL)
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
  })

  it("writes nothing when nothing was typed", async () => {
    await openThe29th()
    await click("Modifier")
    await field("Titre")
    await click("Enregistrer")
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Titre" })).toBeNull(),
    )
    expect(state().personalEvents).toHaveLength(2)
  })

  it("of its hours is for it alone, once it had its own, and says so", async () => {
    await open("2026-10-19", "Vendredi 23 octobre")
    await click("Modifier")
    await field("Titre")
    const only = "Vos changements ne concerneront que cet événement."
    expect(screen.queryByText(only)).toBeNull()
    const start = screen.getByLabelText("Heure de début")
    await userEvent.clear(start)
    await userEvent.type(start, "20:00")
    await screen.findByText(only)
    await click("Enregistrer")
    // No question: there is no choice.
    await screen.findByText("Événement modifié")
    expect(dates()).toEqual(
      ALL.map((date) =>
        date.startsWith("10-23") ? "10-23 20:00 Basket" : date,
      ),
    )
  })

  it("adds the event again when another tab removed its date", async () => {
    await openThe29th()
    await rename("Handball")
    await act(() => storeSeries(otherTab, { marks: [hideDate("2026-10-29")] }))
    await screen.findByText(/^Cet événement n’existe plus/)
    await click("Enregistrer")
    await screen.findByText("Événement ajouté")
    expect(dates()).toEqual(
      ALL.map((date) =>
        date.startsWith("10-29") ? "10-29 18:30 Handball" : date,
      ),
    )
  })
})

describe("a question that is too old", () => {
  const changed = "Ces événements ont changé entre-temps. Vérifiez votre choix."
  const notSaved =
    "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."

  it("is asked again with the new numbers, and nothing is written", async () => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await pick("Tous les événements")
    await act(() => storeSeries(otherTab, { marks: [hideDate("2026-11-12")] }))
    await click("Supprimer 9 événements")
    await screen.findByText(changed)
    expect(dates()).toEqual(without("11-12"))
    // The answer stays picked, with its new number.
    expect(
      screen.getByRole("radio", { name: "Tous les événements" }),
    ).toHaveFocus()
    expect(answers()[2]).toContain("8 événements, dont 1 passé")
    await click("Supprimer 8 événements")
    await isClosed()
    expect(dates()).toEqual([])
  })

  it("goes away when the date became the only one", async () => {
    await open("2026-10-12", "Jeudi 15 octobre")
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await act(() =>
      writeWorkspace(otherTab, async (tx) => {
        await tx.remove("personalEvents", ON_FRIDAY.id)
        await tx.set("personalEvents", BASKET.id, {
          repeat: { ...BASKET.repeat, until: "2026-10-15" },
        })
      }),
    )
    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }))
    await screen.findByText(notSaved)
    expect(dates()).toEqual(["10-15 18:30 Basket"])
    expect(await button("Supprimer")).toHaveFocus()
  })

  it("closes with its date", async () => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await act(() => storeSeries(otherTab, { marks: [hideDate("2026-10-29")] }))
    await isClosed()
    expect(dates()).toEqual(without("10-29"))
  })
})

it("says that an undo comes too late, and leaves what the other tab did", async () => {
  await openThe29th()
  await click("Supprimer")
  await screen.findByRole("radio", { name: "Cet événement" })
  await userEvent.keyboard("{ArrowDown}{Enter}")
  await isClosed()
  await act(() =>
    writeWorkspace(otherTab, (tx) =>
      tx.set("personalEvents", BASKET.id, { repeat: null }),
    ),
  )
  const before = dates()
  const reported = vi.spyOn(console, "error").mockReturnValue()
  await undo("Événements supprimés")
  await screen.findByText(
    "Cet événement a changé depuis. L’annulation n’est plus possible.",
  )
  reported.mockRestore()
  expect(dates()).toEqual(before)
})

it("gives a date its own tasks, with the field and the focus as they were", async () => {
  await openThe29th()
  await click("Ajouter une tâche")
  const field = () => screen.getByRole("textbox", { name: "Nouvelle tâche" })
  await userEvent.type(field(), "Chaussures{Enter}")
  await screen.findByRole("button", { name: "Modifier : Chaussures" })
  expect(field()).toHaveFocus()
  expect(field()).toHaveValue("")
  expect(screen.getByText("Tâche ajoutée")).toBeInTheDocument()
  const details = screen.getByRole("dialog")
  expect(details).toHaveTextContent(/jeudi 29 octobre/i)
  expect(details).not.toHaveTextContent("Modifié pour cette date")
  await userEvent.type(field(), "Gourde{Enter}")
  await screen.findByRole("button", { name: "Modifier : Gourde" })
  expect(dates()).toEqual(ALL)
  expect(state().personalEvents).toHaveLength(3)
  await userEvent.click(await button("sheet.close"))
  await isClosed()
  expect(tileOn("Jeudi 29 octobre")).toHaveAccessibleName(/2/)
})
