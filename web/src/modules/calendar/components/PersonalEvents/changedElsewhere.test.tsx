import {
  act,
  configure,
  createEvent,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { SeriesAnswer } from "@timecalendar/client-core/events"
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
import {
  deletion,
  edit,
  moveBy,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import { tileOn } from "../../testing/SeriesPage"
import {
  ALL_DATES,
  button,
  click,
  openThe29th,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
  storeSeries,
} from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// The details and the question of a date, while another tab changes its series. The real
// store is under them.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const NOT_SAVED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."
const ASKED_AGAIN =
  "Ces événements ont changé entre-temps. Vérifiez votre choix."

let otherTab: WorkspaceBackend
const texts = () => useWorkspaceStore.getState().tasks.map(({ text }) => text)
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
const newField = () => screen.findByRole("textbox", { name: "Nouvelle tâche" })
const wait = (time: number) =>
  act(() => new Promise((resolve) => setTimeout(resolve, time)))
/** What the other tab does. */
const write: Write = (work) => writeWorkspace(otherTab, work)
const elsewhere = (
  day: string,
  editOf: Parameters<typeof edit>[2],
  answer: SeriesAnswer,
) => act(() => edit(write, day, editOf, answer))
/** "Jamais" on its first date, which keeps the id of the series. */
const endSeries = () =>
  act(() =>
    writeWorkspace(otherTab, async (tx) => {
      await tx.remove("personalEvents", ON_FRIDAY.id)
      await tx.set("personalEvents", BASKET.id, { repeat: null })
    }),
  )

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-21T08:00:00Z"))
  const reported = vi.spyOn(console, "error").mockReturnValue()
  otherTab = await openTestWorkspace()
  await act(() =>
    storeSeries(otherTab, {
      rows: [BASKET, ON_FRIDAY],
      marks: [hideDate("2026-11-05")],
    }),
  )
  return () => {
    reported.mockRestore()
    vi.useRealTimers()
  }
})

describe("the details of a date that is gone", () => {
  it("delete nothing before they close", async () => {
    await openThe29th()
    const remove = await button("Supprimer")
    await endSeries()
    // Not `userEvent`, which can wait longer than the details do.
    fireEvent.click(remove)
    expect(screen.queryByRole("dialog")).not.toBeNull()
    await isClosed()
    await wait(100)
    expect(shownDates()).toEqual(ALL_DATES.slice(0, 1))
    expect(screen.queryByText("Événement supprimé")).toBeNull()
  })

  it("open no form for the event that is left", async () => {
    await openThe29th()
    const change = await button("Modifier")
    await endSeries()
    fireEvent.click(change)
    await isClosed()
    expect(screen.queryByRole("textbox", { name: "Titre" })).toBeNull()
  })

  it("take no press on the tasks of the event that is left", async () => {
    await act(() =>
      writeWorkspace(otherTab, (tx) =>
        tx.add("tasks", {
          id: "bottle",
          owner: BASKET.id,
          text: "Gourde",
          done: false,
          position: "a0",
        }),
      ),
    )
    await openThe29th()
    await endSeries()
    const [remove] = screen.getAllByRole("button", {
      name: "Supprimer : Gourde",
    })
    if (!remove) throw new Error("No task")
    fireEvent.click(remove)
    await isClosed()
    await wait(100)
    expect(texts()).toEqual(["Gourde"])
  })

  it("keep the task that was being typed, and an undo gives it back", async () => {
    await openThe29th()
    await click("Ajouter une tâche")
    await userEvent.type(await newField(), "Chaussures")
    const undo = await elsewhere("10-29", deletion, "all")
    await isClosed()
    await screen.findByText(NOT_SAVED)
    expect(texts()).toEqual([])

    // The series and its changed date come back under new ids.
    await act(() => write(undo))
    await waitFor(() => expect(shownDates()).toEqual(ALL_DATES))
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    expect(await newField()).toHaveValue("Chaussures")
    await userEvent.type(await newField(), "{Enter}")
    await waitFor(() => expect(texts()).toEqual(["Chaussures"]))
  })

  it("save no text on the date that takes its day", async () => {
    await act(() => write((tx) => tx.remove("personalEvents", ON_FRIDAY.id)))
    await openThe29th()
    await click("Ajouter une tâche")
    await userEvent.type(await newField(), "Chaussures")
    await elsewhere("10-29", deletion, "this")
    await isClosed()
    await elsewhere("10-15", moveBy(7), "all")
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await screen.findByRole("dialog")
    expect(screen.queryByRole("textbox")).toBeNull()
    await click("sheet.close")
    await isClosed()
    await wait(100)
    expect(texts()).toEqual([])
  })

  it("keep the new text of a task apart from the one that an undo makes again", async () => {
    await openThe29th()
    await click("Ajouter une tâche")
    await userEvent.type(await newField(), "Lire{Enter}")
    await click("Modifier : Lire")
    const field = () => screen.findByRole("textbox", { name: "Tâche" })
    await userEvent.type(await field(), " deux pages")
    const undo = await elsewhere("10-29", deletion, "this")
    await isClosed()
    await screen.findByText(NOT_SAVED)

    await act(() => write(undo))
    await waitFor(() => expect(texts()).toEqual(["Lire"]))
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await button("Modifier : Lire")
    expect(screen.queryByRole("textbox", { name: "Tâche" })).toBeNull()
    // It is a text of another task: the date can still be deleted.
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    expect(texts()).toEqual(["Lire"])
  })
})

describe("a question that is asked again", () => {
  const askAgain = async () => {
    await openThe29th()
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await questionTakesAnswers()
    await userEvent.keyboard("{ArrowDown}{ArrowDown}")
    const confirm = await button("Supprimer 9 événements")
    await act(() => storeSeries(otherTab, { marks: [hideDate("2026-11-12")] }))
    confirm.focus()
    fireEvent.click(confirm)
    await screen.findByText(ASKED_AGAIN)
    return button("Supprimer 8 événements")
  }
  const LEFT = ALL_DATES.filter((date) => !date.startsWith("11-12"))

  it("does not take the second press of a double click", async () => {
    const confirm = await askAgain()
    expect(confirm).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(confirm)
    const all = screen.getByRole("radio", { name: "Tous les événements" })
    fireEvent.keyDown(all, { key: "Enter" })
    await wait(100)
    expect(shownDates()).toEqual(LEFT)
    expect(confirm).toBeEnabled()

    await waitFor(() =>
      expect(confirm).toHaveAttribute("aria-disabled", "false"),
    )
    expect(shownDates()).toEqual(LEFT)
    fireEvent.click(confirm)
    await isClosed()
    expect(shownDates()).toEqual([])
  })

  it("does not take a key that is held down", async () => {
    const confirm = await askAgain()
    await waitFor(() =>
      expect(confirm).toHaveAttribute("aria-disabled", "false"),
    )
    const held = { key: "Enter", repeat: true }
    // The browser presses the button for a key that nobody refuses.
    const onButton = createEvent.keyDown(confirm, held)
    fireEvent(confirm, onButton)
    expect(onButton.defaultPrevented).toBe(true)
    const all = screen.getByRole("radio", { name: "Tous les événements" })
    fireEvent.keyDown(all, held)
    await wait(100)
    expect(shownDates()).toEqual(LEFT)
    fireEvent.keyDown(all, { key: "Enter" })
    await isClosed()
    expect(shownDates()).toEqual([])
  })
})

it("empties the field of a task that a cancelled deletion saved", async () => {
  await openThe29th()
  await click("Ajouter une tâche")
  await userEvent.type(await newField(), "Préparer le sac")
  await click("Supprimer")
  await screen.findByRole("radio", { name: "Cet événement" })
  await userEvent.keyboard("{Escape}")
  await button("Modifier : Préparer le sac")
  expect(await newField()).toHaveValue("")
  await userEvent.type(await newField(), "!{Backspace}{Enter}")
  await wait(100)
  expect(texts()).toEqual(["Préparer le sac"])
  expect(shownDates()).toEqual(ALL_DATES)
})
