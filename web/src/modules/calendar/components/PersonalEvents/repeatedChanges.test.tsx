import { act, configure, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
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
import { useWorkspaceStore } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import type { TaskRow } from "../../store/workspaceRows"
import { writeWorkspace } from "../../store/workspaceWriter"
import {
  field,
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import {
  ALL_DATES,
  button,
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import {
  BASKET,
  DENTIST,
  hideDate,
  ON_FRIDAY,
  storeSeries,
} from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// An event that starts to repeat, a rule that changes and "Jamais", until they are stored.
// The practice of 22 October is on Friday 23, and the one of 5 November is removed.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

let otherTab: WorkspaceBackend
const state = () => useWorkspaceStore.getState()
const title = (text: string | RegExp) => screen.findByText(text)
const answer = (name: string) =>
  userEvent.click(screen.getByRole("radio", { name }))
const undo = async (message: string) => {
  const notice = (await screen.findByText(message)).closest("li")
  if (!notice) throw new Error("The message has no button")
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}

const edit = async (...at: Parameters<typeof openDate>) => {
  await openDate(...at)
  await click("Modifier")
  await screen.findByLabelText("Titre")
}
const editThe29th = () => edit("2026-10-26", "Jeudi 29 octobre")
const editTheFirst = () => edit("2026-10-12", "Jeudi 15 octobre")
const editTheDentist = () => edit("2026-10-26", "Mardi 27 octobre")

const taskOf = (owner: string): TaskRow => ({
  id: "task",
  owner,
  text: "Radio",
  done: false,
  position: "a",
})
const addTask = (owner: string) =>
  act(() => writeWorkspace(otherTab, (tx) => tx.add("tasks", taskOf(owner))))

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  return () => vi.useRealTimers()
})

describe("an event that starts to repeat", () => {
  beforeEach(() => act(() => storeSeries(otherTab, { rows: [DENTIST] })))

  it("becomes a series at once, and its undo takes that back", async () => {
    await editTheDentist()
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await pickRepeat(/^Tous les mois/)
    await click("Nombre de fois")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates().slice(0, 3)).toEqual([
      "10-27 10:00 Dentiste",
      "11-27 10:00 Dentiste",
      "12-27 10:00 Dentiste",
    ])
    expect(storedEvents()).toMatchObject([
      { id: "dentist", repeat: { unit: "month", until: "2027-07-27" } },
    ])
    // The details follow it.
    expect(
      await title("Tous les mois, le 27, jusqu’au 27 juillet 2027"),
    ).toBeVisible()
    await undo("Événement modifié")
    await vi.waitFor(() =>
      expect(shownDates()).toEqual(["10-27 10:00 Dentiste"]),
    )
  })

  it("keeps its tasks on its first date, and its exam mark", async () => {
    await act(() =>
      writeWorkspace(otherTab, async (tx) => {
        await tx.add("tasks", taskOf("dentist"))
        await tx.set("personalEvents", "dentist", { exam: "forced" })
      }),
    )
    await editTheDentist()
    await pickRepeat(/^Toutes les semaines/)
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toMatchObject([{ id: "dentist", exam: "forced" }])
    expect(state().tasks).toMatchObject([{ owner: "dentist" }])
  })

  it("goes to the first of the days picked by hand", async () => {
    await editTheDentist()
    await pickRepeat(/^Personnaliser/)
    await click("Vendredi")
    await click("Mardi")
    await click("Appliquer")
    expect(
      await title("Le premier événement sera le ven. 30 octobre 2026."),
    ).toBeVisible()
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates().slice(0, 2)).toEqual([
      "10-30 10:00 Dentiste",
      "11-06 10:00 Dentiste",
    ])
  })

  it("is saved with its rule as a new one once it is gone", async () => {
    await editTheDentist()
    await pickRepeat(/^Toutes les semaines/)
    await act(() =>
      writeWorkspace(otherTab, (tx) => tx.remove("personalEvents", "dentist")),
    )
    await title(/n’existe plus/)
    expect(await repeatLine()).toHaveTextContent("Tous les mardis")
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toHaveLength(1)
    expect(storedEvents()[0]?.id).not.toBe("dentist")
    expect(shownDates().slice(0, 2)).toEqual([
      "10-27 10:00 Dentiste",
      "11-03 10:00 Dentiste",
    ])
  })
})

describe("the rule of a series", () => {
  beforeEach(() =>
    act(() =>
      storeSeries(otherTab, {
        rows: [BASKET, ON_FRIDAY],
        marks: [hideDate("2026-11-05")],
      }),
    ),
  )

  it("changes for this date and the following ones", async () => {
    await editThe29th()
    await pickRepeat(/^Toutes les 2 semaines/)
    await click("Enregistrer")
    await title("Modifier « Basket » ?")
    await questionTakesAnswers()
    // One date alone has no rule.
    expect(
      screen.getAllByRole("radio").map((one) => one.getAttribute("aria-label")),
    ).toEqual(["Cet événement et les suivants", "Tous les événements"])
    // Given back with what was picked.
    await userEvent.keyboard("{Escape}")
    expect(await button("Enregistrer")).toHaveFocus()
    expect(await repeatLine()).toHaveTextContent(
      "Toutes les 2 semaines, le jeudi",
    )
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await title("Modifier « Basket » ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toEqual([
      "10-15 18:30 Basket",
      "10-23 18:30 Basket",
      "10-29 18:30 Basket",
      "11-12 18:30 Basket",
      "11-26 18:30 Basket",
      "12-10 18:30 Basket",
    ])
    await undo("Événements modifiés")
    await vi.waitFor(() => expect(shownDates()).toEqual(ALL_DATES))
  })

  it("changes for all of them from the first date", async () => {
    await editTheFirst()
    await click("Nombre de fois")
    await click("Enregistrer")
    await title("Modifier tous les événements ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    // Ten dates without the one that was removed.
    expect(shownDates()).toEqual([...ALL_DATES, "12-24 18:30 Basket"])
  })

  it("stops on the date that is open", async () => {
    await editTheFirst()
    await pickRepeat(/^Jamais/)
    expect(
      await title(
        "Les dates suivantes seront supprimées, sauf celles que vous avez modifiées ou qui ont des tâches.",
      ),
    ).toBeVisible()
    await click("Enregistrer")
    await title("Supprimer les dates suivantes ?")
    // The dates of the question count the open one, and those that go do not.
    expect(await title("Du 29 oct. au 17 déc. 2026")).toBeVisible()
    expect(await title("7 événements")).toBeVisible()
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toEqual(ALL_DATES.slice(0, 2))
    await undo("Événements modifiés")
    await vi.waitFor(() => expect(shownDates()).toEqual(ALL_DATES))
  })

  it("says the same of the hours that change with it", async () => {
    await editThe29th()
    await pickRepeat(/^Toutes les 2 semaines/)
    await fill("Heure de début", "19:00")
    await click("Enregistrer")
    await title("Modifier « Basket » ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates().slice(1, 4)).toEqual([
      "10-23 18:30 Basket",
      "10-29 19:00 Basket",
      "11-12 19:00 Basket",
    ])
  })

  it("asks which dates when only a text changes", async () => {
    await editThe29th()
    await fill("Titre", "Match")
    await click("Enregistrer")
    await title("Modifier « Basket » ?")
    await questionTakesAnswers()
    await answer("Tous les événements")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates().every((date) => date.endsWith("Match"))).toBe(true)
  })

  // The cut gives these dates to another event, and the undo removes it.
  it("gives the details their date back with the undo", async () => {
    await editThe29th()
    await fill("Titre", "Match")
    await click("Enregistrer")
    await title("Modifier « Basket » ?")
    await questionTakesAnswers()
    await answer("Cet événement et les suivants")
    await click("Enregistrer")
    await formIsClosed()
    const details = await screen.findByRole("dialog")
    await vi.waitFor(() => expect(details).toHaveTextContent("Match"))

    await undo("Événements modifiés")
    await vi.waitFor(() => expect(details).toHaveTextContent("Basket"))
    // Longer than a date can be missing, and than the details take to close.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)))
    expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 29 octobre/i)
    expect(screen.getByRole("dialog")).toHaveTextContent("Basket")
  })

  it("keeps what is picked when another tab changes the series", async () => {
    await editThe29th()
    await pickRepeat(/^Jamais/)
    await act(() =>
      writeWorkspace(otherTab, (tx) =>
        tx.set("personalEvents", "basket", { color: "#4CAF50" }),
      ),
    )
    expect(await repeatLine()).toHaveTextContent("Jamais")
    expect(field("Titre")).toHaveValue("Basket")
    await addTask("friday-23")
    await click("Enregistrer")
    await title("Supprimer les dates suivantes ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toEqual(ALL_DATES.slice(0, 3))
    expect(storedEvents()[0]).toMatchObject({ color: "#4CAF50" })
  })

  it("asks again when the dates change under its question", async () => {
    await editThe29th()
    await pickRepeat(/^Jamais/)
    await click("Enregistrer")
    await title("Supprimer les dates suivantes ?")
    await questionTakesAnswers()
    // Two dates less, removed in the other tab.
    await act(() =>
      storeSeries(otherTab, {
        marks: [hideDate("2026-11-12"), hideDate("2026-11-19")],
      }),
    )
    await userEvent.keyboard("{Enter}")
    await title("Ces événements ont changé entre-temps. Vérifiez votre choix.")
    expect(await title("4 événements")).toBeVisible()
    expect(shownDates()).toHaveLength(ALL_DATES.length - 2)
  })
})
