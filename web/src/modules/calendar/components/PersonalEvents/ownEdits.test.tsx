import "fake-indexeddb/auto"
import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type {
  Day,
  EventFormValues,
  SeriesContent,
  SeriesEdit,
} from "@timecalendar/client-core/events"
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
import { storeContent } from "../../../sync/testing/seriesContent"
import {
  BASKETS,
  deletion,
  edit,
  linesOf,
  THURSDAYS,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { addTask } from "../../store/taskEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"
import {
  button,
  click,
  dateOn,
  questionTakesAnswers,
} from "../../testing/seriesScreen"

// A text is typed in the details of a date, and is not submitted. Then the student changes
// that date on this page, deletes it, or takes an edit back: the text goes with the date
// where it was typed, and with no other one.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const NOT_SAVED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."

/** At 00:30 in Paris: 25 October has 25 hours, and two dates of a series in UTC. */
const DAILY: SeriesContent = {
  ...BASKETS,
  events: [
    {
      ...BASKETS.events[0]!,
      time: {
        startsAt: new Date("2026-10-24T22:30:00Z"),
        endsAt: new Date("2026-10-24T22:45:00Z"),
      },
      repeat: {
        ...BASKETS.events[0]!.repeat!,
        from: "2026-10-24",
        unit: "day",
        zone: "UTC",
      },
    },
  ],
}

const PRACTICES = THURSDAYS.map((day) => `${day} Basket`)

const field = (name: string) => screen.findByRole("textbox", { name })
const newField = () => field("Nouvelle tâche")
const typeTask = async (text: string) => {
  await click("Ajouter une tâche")
  await userEvent.type(await newField(), text)
}
const close = async () => {
  await click("sheet.close")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}
/** Answers the question over the form, for all the dates. */
const saveForAll = async () => {
  await click("Enregistrer")
  await userEvent.click(
    await screen.findByRole("radio", { name: "Tous les événements" }),
  )
  await questionTakesAnswers()
  await click("Enregistrer")
}
const undo = async (message: string) => {
  const notice = (await screen.findByText(message)).closest("li")!
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}
/** The dates of this page, with their tasks. */
const lines = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))
const withTasks = () => lines().filter((line) => line.split(" ").length > 2)

/** Another name, and one day later. */
const renameAndMove = (opened: EventFormValues): SeriesEdit => {
  const later = (time: Date) => new Date(time.getTime() + 24 * 60 * 60 * 1000)
  const { startsAt, endsAt } = opened
  const saved = {
    ...opened,
    title: "Handball",
    startsAt: later(startsAt),
    endsAt: later(endsAt),
  }
  return { do: "change", form: { opened, saved, zone: "Europe/Paris" } }
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("a text that waits, %s", (_name, open) => {
  let write: Write
  let settle: () => Promise<void>
  type Page = Awaited<ReturnType<typeof openElsewhere>>
  let elsewhere: Page["elsewhere"]
  let slowDown: Page["slowDown"]
  let holdWrites: Page["holdWrites"]
  beforeEach(async () => {
    toast.dismiss()
    const reported = vi.spyOn(console, "error").mockReturnValue()
    const page = await openElsewhere(open)
    ;({ write, settle, elsewhere, slowDown, holdWrites } = page)
    return () => reported.mockRestore()
  })
  const show = async (
    content: SeriesContent,
    tile: string,
    day: Day = "2026-10-26",
  ) => {
    await elsewhere(() => write(storeContent(content)))
    renderWithProviders(<SeriesPage day={day} />)
    if (tile) await userEvent.click(tileOn(tile))
  }

  it("goes with its date when the student moves them all by a week", async () => {
    await show(BASKETS, "")
    await elsewhere(() => write(addTask(dateOn("2026-10-22"), "Ball")))
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await typeTask("Water")
    await click("Modifier")
    fireEvent.change(await screen.findByLabelText("Date de début"), {
      target: { value: "2026-11-05" },
    })
    await saveForAll()
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 5 novembre/i),
    )
    expect(await newField()).toHaveValue("Water")
    await close()
    await waitFor(() => expect(withTasks()).toHaveLength(2))
    // "Ball" was on 22 October, and moved too.
    expect(withTasks()).toEqual(["10-29 Basket Ball", "11-05 Basket Water"])
  })

  it("holds back the removal of another date, with one message", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await typeTask("Shoes")
    await elsewhere(() => edit(write, "10-22", renameAndMove, "following"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await screen.findByText(NOT_SAVED)
    toast.dismiss()
    await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull())

    await userEvent.click(tileOn("Vendredi 30 octobre"))
    expect(await newField()).toHaveValue("Shoes")
    await click("Supprimer")
    expect(await screen.findAllByText(NOT_SAVED)).toHaveLength(1)
    expect(screen.queryByRole("radio")).toBeNull()
    toast.dismiss()
    await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull())
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await settle()
    expect(withTasks()).toEqual([])
    expect(lines()).toContain("10-30 Handball")
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  it("stays on its hour when an undo is about the other date of its day", async () => {
    await show(DAILY, "", "2026-10-19")
    const [early, late] = within(
      screen.getByRole("region", { name: "Dimanche 25 octobre" }),
    ).getAllByRole("button")
    await userEvent.click(early!)
    await click("Modifier")
    const title = await field("Titre")
    await userEvent.clear(title)
    await userEvent.type(title, "Handball")
    await saveForAll()
    await screen.findByText("Événements modifiés")
    // The form is gone, over the details.
    await button("Modifier")
    await close()

    await userEvent.click(late!)
    expect(await screen.findByRole("dialog")).toHaveTextContent("23:30")
    await typeTask("Water")
    await undo("Événements modifiés")
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent("Basket"),
    )
    expect(screen.getByRole("dialog")).toHaveTextContent("23:30")
    await close()
    await waitFor(() => expect(withTasks()).toHaveLength(1))
    expect(withTasks()).toEqual(["10-25 Basket Water"])
    const { tasks, personalEvents } = useWorkspaceStore.getState()
    const event = personalEvents.find(({ id }) => id === tasks[0]!.owner)
    expect(event!.time.start).toBe("2026-10-25T22:30:00.000Z")
  })

  it("is deleted with its date, which its first task made an event of its own", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await typeTask("Water")
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await questionTakesAnswers()
    await userEvent.click(await button("Supprimer"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await screen.findByText("Événement supprimé")
    expect(lines()).not.toContain("10-29 Basket")
    expect(withTasks()).toEqual([])
    await undo("Événement supprimé")
    await waitFor(() => expect(withTasks()).toEqual(["10-29 Basket Water"]))
  })

  it("is told once with the text of a task, when both lose their date", async () => {
    await show(BASKETS, "")
    await elsewhere(() => write(addTask(dateOn("2026-10-29"), "Ball")))
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await userEvent.type(await newField(), "Water")
    await click("Modifier : Ball")
    await userEvent.type(await field("Tâche"), " shoes")
    await elsewhere(() => edit(write, "10-29", deletion, "this"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await screen.findByText(NOT_SAVED)
    await settle()
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1)
    expect(withTasks()).toEqual([])
  })

  it("is saved with the one before while the storage is slow", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await click("Ajouter une tâche")
    const goOn = slowDown()
    await userEvent.type(await newField(), "Shoes{Enter}")
    await userEvent.type(await newField(), "Socks{Enter}")
    await userEvent.type(await newField(), "Water")
    await close()
    await goOn()
    await waitFor(() => expect(withTasks()).toHaveLength(1))
    const [line] = withTasks()
    // In no order here.
    expect(line!.split(" ").toSorted()).toEqual(
      ["10-29", "Basket", "Shoes", "Socks", "Water"].toSorted(),
    )
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  it("stays in the details while the one before it is slow to be saved", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await click("Ajouter une tâche")
    const { writeOne, writeAll } = holdWrites()
    await userEvent.type(await newField(), "Shoes{Enter}")
    await userEvent.type(await newField(), "Socks{Enter}")
    await userEvent.type(await newField(), "Water")
    // The date has an event of its own now, and the second task still waits.
    await writeOne()
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)))
    expect(screen.getByRole("dialog")).toHaveTextContent("Shoes")
    expect(await newField()).toHaveValue("Water")
    await userEvent.keyboard("{Enter}")
    await writeAll()
    await waitFor(() => expect(withTasks()[0]).toContain("Water"))
    expect(withTasks()).toHaveLength(1)
    expect(withTasks()[0]).toMatch(/^10-29 (?=.*Shoes)(?=.*Socks)/u)
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  /** All the practices one week later, from the form of 29 October. */
  const moveAllByAWeek = async () => {
    await click("Modifier")
    fireEvent.change(screen.getByLabelText("Date de début"), {
      target: { value: "2026-11-05" },
    })
    await saveForAll()
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 5 novembre/i),
    )
  }

  it("goes with the one before it when the student takes a move back just before", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await moveAllByAWeek()
    await click("Ajouter une tâche")
    const { writeOne, writeAll } = holdWrites()
    await undo("Événements modifiés")
    await userEvent.type(await newField(), "Shoes{Enter}")
    await userEvent.type(await newField(), "Water")
    await writeOne()
    await userEvent.type(await newField(), "{Enter}")
    await writeAll()
    await waitFor(() => expect(withTasks()[0]).toContain("Water"))
    expect(withTasks()).toHaveLength(1)
    expect(withTasks()[0]).toMatch(/^10-29 (?=.*Shoes)/u)
  })

  it.each(["Cet événement", "Cet événement et les suivants"])(
    "asks again about its own date once the move is taken back: %s",
    async (answer) => {
      await show(BASKETS, "Jeudi 29 octobre")
      await moveAllByAWeek()
      await click("Supprimer")
      await userEvent.click(await screen.findByRole("radio", { name: answer }))
      await questionTakesAnswers()
      await undo("Événements modifiés")
      await waitFor(() => expect(lines()).toEqual(PRACTICES))
      // The dates are others: it is asked again, about 29 October.
      await click(/^Supprimer/u)
      await screen.findByText(/ont changé entre-temps/u)
      expect(lines()).toEqual(PRACTICES)
      expect(screen.getByRole("dialog")).toHaveTextContent("29 octobre 2026")
      expect(screen.getByRole("dialog")).not.toHaveTextContent(/5 nov/u)
      await waitFor(async () =>
        expect(await button(/^Supprimer/u)).toHaveAttribute(
          "aria-disabled",
          "false",
        ),
      )
      await click(/^Supprimer/u)
      await waitFor(() => expect(lines()).not.toContain("10-29 Basket"))
      const isOne = answer === "Cet événement"
      expect(lines()).toEqual(
        PRACTICES.filter((day) =>
          isOne ? !day.startsWith("10-29") : day < "10-29",
        ),
      )
    },
  )

  it("is there for a deletion pressed while the storage is slow", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await click("Ajouter une tâche")
    const goOn = slowDown()
    await userEvent.type(await newField(), "Shoes{Enter}")
    await click("Supprimer")
    await goOn()
    await screen.findByRole("radio", { name: "Cet événement" })
    await questionTakesAnswers()
    await userEvent.click(await button("Supprimer"))
    await screen.findByText("Événement supprimé")
    expect(lines()).not.toContain("10-29 Basket")
    expect(withTasks()).toEqual([])
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  it("is there for a form saved while the storage is slow", async () => {
    await show(BASKETS, "Jeudi 29 octobre")
    await click("Ajouter une tâche")
    const goOn = slowDown()
    await userEvent.type(await newField(), "Shoes{Enter}")
    await click("Modifier")
    const title = await field("Titre")
    await userEvent.clear(title)
    await userEvent.type(title, "Handball")
    await click("Enregistrer")
    await goOn()
    await screen.findByRole("radio", { name: "Cet événement" })
    await questionTakesAnswers()
    await click("Enregistrer")
    await waitFor(() => expect(withTasks()).toEqual(["10-29 Handball Shoes"]))
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })
})
