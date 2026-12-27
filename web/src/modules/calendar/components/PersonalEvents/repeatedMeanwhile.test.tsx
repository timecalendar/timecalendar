import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type {
  EventFormValues,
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
import {
  deletion,
  edit as editElsewhere,
  rename,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import {
  field,
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import { SeriesPage } from "../../testing/SeriesPage"
import {
  button,
  click,
  openDate,
  openThe29th,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, ON_FRIDAY, storeSeries } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// Two keys in a row, and what another tab does to the series while its form is open. The
// practice is on every Thursday from 15 October to 17 December 2026, ten times.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

let otherTab: WorkspaceBackend
const said = (text: string | RegExp) => screen.findByText(text)
const elsewhere = (...[day, what, answer]: Elsewhere) =>
  act(() =>
    editElsewhere((work) => writeWorkspace(otherTab, work), day, what, answer),
  )
type Elsewhere =
  Parameters<typeof editElsewhere> extends [unknown, ...infer Rest]
    ? Rest
    : never

const editThe29th = async (repeat: Partial<typeof BASKET.repeat> = {}) => {
  const rows = [{ ...BASKET, repeat: { ...BASKET.repeat!, ...repeat } }]
  await act(() => storeSeries(otherTab, { rows }))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await repeatLine()
}
const typeTimes = async (times: string) => {
  await click("Nombre de fois")
  await userEvent.clear(field("Nombre de fois"))
  await userEvent.type(field("Nombre de fois"), times)
}
const addSeries = async () => {
  renderWithProviders(<SeriesPage day="2026-10-12" />)
  await click("New event")
  await userEvent.type(await screen.findByLabelText("Titre"), "Basket")
  await pickRepeat(/^Toutes les semaines/)
}
const undo = async (message: string) => {
  const notice = (await said(message)).closest("li")
  if (!notice) throw new Error("The message has no button")
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  return () => vi.useRealTimers()
})

describe("two keys in a row", () => {
  it("do not delete the dates that follow with Jamais", async () => {
    await editThe29th()
    await pickRepeat(/^Jamais/)
    const save = await button("Enregistrer")
    save.focus()
    await userEvent.keyboard("{Enter}{Enter}")
    expect(await said("Supprimer les dates suivantes ?")).toBeVisible()
    await userEvent.keyboard("{Enter}")
    expect(shownDates()).toHaveLength(10)
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toHaveLength(3)
  })

  it("do not delete a series from its details", async () => {
    await act(() => storeSeries(otherTab, { rows: [BASKET] }))
    await openDate("2026-10-12", "Jeudi 15 octobre")
    const remove = await button("Supprimer")
    remove.focus()
    await userEvent.keyboard("{Enter}")
    await said("Supprimer « Basket » ?")
    await userEvent.keyboard("{ArrowDown}{Enter}{Enter}")
    expect(shownDates()).toHaveLength(10)
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(shownDates()).toHaveLength(0))
  })
})

describe("the undo of a new series", () => {
  it("takes all of it back", async () => {
    await addSeries()
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toHaveLength(1)
    await undo("Événement ajouté")
    await waitFor(() => expect(storedEvents()).toHaveLength(0))
    expect(useWorkspaceStore.getState().failure).toBeNull()
  })

  it.each([
    ["has another title", rename, "all"],
    ["lost a date", deletion, "this"],
    ["was cut", rename, "following"],
  ] as const)("is refused once it %s", async (_, what, answer) => {
    await addSeries()
    await click("Enregistrer")
    await formIsClosed()
    await elsewhere("10-22", what, answer)
    const before = shownDates()
    await undo("Événement ajouté")
    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure).toEqual({
        reason: "undoRefused",
      }),
    )
    expect(shownDates()).toEqual(before)
  })

  it("is refused once it has a task", async () => {
    await addSeries()
    await click("Enregistrer")
    await formIsClosed()
    const owner = storedEvents()[0]!.id
    const task = { id: "task", text: "Sac", done: false, position: "a" }
    await act(() =>
      writeWorkspace(otherTab, (tx) => tx.add("tasks", { ...task, owner })),
    )
    await undo("Événement ajouté")
    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure).not.toBeNull(),
    )
    expect(storedEvents()).toHaveLength(1)
  })
})

describe("a series that another tab changes", () => {
  it("still stops after a date before was changed alone", async () => {
    await editThe29th()
    await pickRepeat(/^Jamais/)
    await elsewhere("10-22", rename, "this")
    await click("Enregistrer")
    await said("Supprimer les dates suivantes ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toEqual([
      "10-15 18:30 Basket",
      "10-22 18:30 Handball",
      "10-29 18:30 Basket",
    ])
  })

  it.each([
    // Its own number changed, which a series without an end does not have.
    ["an end", {}, true],
    ["no end", { until: null }, false],
  ])(
    "keeps the number that was picked, for a series with %s",
    async (_, repeat, isAskedAgain) => {
      await editThe29th(repeat)
      await typeTimes("4")
      expect(await said("jeu. 19 novembre 2026")).toBeVisible()
      await click("Enregistrer")
      await said("Modifier « Basket » ?")
      await questionTakesAnswers()
      await elsewhere("11-05", deletion, "this")
      await userEvent.keyboard("{Enter}")
      if (isAskedAgain) {
        await said(
          "Ces événements ont changé entre-temps. Vérifiez votre choix.",
        )
        await questionTakesAnswers()
        await userEvent.keyboard("{Enter}")
      }
      await formIsClosed()
      expect(shownDates().slice(2)).toEqual([
        "10-29 18:30 Basket",
        "11-12 18:30 Basket",
        "11-19 18:30 Basket",
        "11-26 18:30 Basket",
      ])
    },
  )
})

describe("a series that another tab makes longer", () => {
  const longer = (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: opened, zone: "Europe/Paris" },
    repeat: { until: "2026-12-24" },
  })
  const savesTheRoom = async () => {
    await userEvent.clear(field("Lieu"))
    await userEvent.type(field("Lieu"), "Piscine")
    await click("Enregistrer")
    const all = { name: "Tous les événements" }
    await userEvent.click(await screen.findByRole("radio", all))
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
  }

  it.each([
    ["after", "Nombre de fois"],
    ["after", "Jamais"],
    ["before", "Nombre de fois"],
  ])(
    "keeps its new end when the change comes %s the way back from %s",
    async (when, kind) => {
      await editThe29th()
      await click(kind)
      if (when === "before") await elsewhere("10-15", longer, "all")
      await click("À une date")
      if (when === "after") {
        expect(field("Jusqu’au")).toHaveValue("2026-12-17")
        await elsewhere("10-15", longer, "all")
      }
      await waitFor(() => expect(field("Jusqu’au")).toHaveValue("2026-12-24"))
      await savesTheRoom()
      expect(storedEvents()).toMatchObject([
        { location: "Piscine", repeat: { until: "2026-12-24" } },
      ])
    },
  )

  it("keeps its new end when the student had put the old one back", async () => {
    await editThe29th()
    await fill("Jusqu’au", "2026-12-10")
    await fill("Jusqu’au", "2026-12-17")
    await click("Nombre de fois")
    await elsewhere("10-15", longer, "all")
    await click("À une date")
    expect(field("Jusqu’au")).toHaveValue("2026-12-24")
    await savesTheRoom()
    expect(storedEvents()).toMatchObject([
      { location: "Piscine", repeat: { until: "2026-12-24" } },
    ])
  })

  it("proposes three months for a date that is before the new start", async () => {
    await editThe29th()
    await fill("Jusqu’au", "2026-11-05")
    await click("Nombre de fois")
    await fill("Date de début", "2026-11-06")
    await click("À une date")
    expect(field("Jusqu’au")).toHaveValue("2027-02-06")
  })

  it("keeps a date that the student typed", async () => {
    await editThe29th()
    await fill("Jusqu’au", "2026-12-10")
    await click("Nombre de fois")
    await click("À une date")
    await elsewhere("10-15", longer, "all")
    expect(field("Jusqu’au")).toHaveValue("2026-12-10")
  })
})

describe("a series that another tab deletes", () => {
  const isGone = async () => {
    await elsewhere("10-22", deletion, "all")
    await said(/n’existe plus/)
  }

  it("is added again with the end that the form shows", async () => {
    await editThe29th()
    await pickRepeat(/^Tous les jours/)
    expect(field("Jusqu’au")).toHaveValue("2026-12-17")
    await isGone()
    expect(field("Jusqu’au")).toHaveValue("2026-12-17")
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toMatchObject([
      { repeat: { from: "2026-10-29", unit: "day", until: "2026-12-17" } },
    ])
  })

  it("is added again with the rule that the form shows", async () => {
    await editThe29th()
    await isGone()
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toMatchObject([
      { repeat: { unit: "week", until: "2026-12-17" } },
    ])
  })

  it("is added again without an end once Jamais is picked", async () => {
    await editThe29th()
    await isGone()
    await click("Jamais")
    expect(screen.queryByLabelText("Jusqu’au")).toBeNull()
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toMatchObject([
      { repeat: { from: "2026-10-29", until: null } },
    ])
  })

  it("has its own end again after another kind", async () => {
    await editThe29th()
    await isGone()
    await click("Nombre de fois")
    await click("À une date")
    expect(field("Jusqu’au")).toHaveValue("2026-12-17")
    await click("Enregistrer")
    await formIsClosed()
    expect(storedEvents()).toMatchObject([{ repeat: { until: "2026-12-17" } }])
  })

  it("asks before it loses an end that was picked", async () => {
    await editThe29th()
    await typeTimes("4")
    await isGone()
    expect(field("Nombre de fois")).toHaveValue("4")
    await userEvent.keyboard("{Escape}")
    expect(await said("Abandonner les modifications ?")).toBeVisible()
  })

  it("is added alone when the other dates are still there", async () => {
    await editThe29th()
    const before = shownDates()
    await elsewhere("10-29", deletion, "this")
    await said(/n’existe plus/)
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates()).toEqual(before)
    expect(storedEvents()).toHaveLength(2)
  })

  it("closes at once when nothing was typed", async () => {
    await editThe29th()
    await isGone()
    await userEvent.keyboard("{Escape}")
    await formIsClosed()
  })
})

describe("a date that another tab deletes, and not its series", () => {
  const openRenamed = async () => {
    await act(() => storeSeries(otherTab, { rows: [BASKET] }))
    await elsewhere("10-29", rename, "this")
    await openThe29th()
  }
  const openMoved = async () => {
    await act(() => storeSeries(otherTab, { rows: [BASKET, ON_FRIDAY] }))
    await openDate("2026-10-19", "Vendredi 23 octobre")
  }
  const openWithTask = async () => {
    await act(() => storeSeries(otherTab, { rows: [BASKET] }))
    await openThe29th()
    await click("Ajouter une tâche")
    const task = await screen.findByRole("textbox", { name: "Nouvelle tâche" })
    await userEvent.type(task, "Lire{Enter}")
    await button("Modifier : Lire")
  }

  // Each one is an event of its own, whose id is not the one of its series.
  it.each<[was: string, open: () => Promise<void>, day: string]>([
    ["renamed", openRenamed, "10-29"],
    ["moved", openMoved, "10-23"],
    ["given a task", openWithTask, "10-29"],
  ])("comes back alone when it was %s before", async (_, open, day) => {
    await open()
    await click("Modifier")
    await repeatLine()
    const before = shownDates()
    await elsewhere(day, deletion, "this")
    await said(/n’existe plus/)
    expect(shownDates()).toHaveLength(9)
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates()).toEqual(before)
  })

  it("comes back with the rule when its series is deleted too", async () => {
    await openRenamed()
    await click("Modifier")
    await repeatLine()
    await elsewhere("10-22", deletion, "all")
    await said(/n’existe plus/)
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
  })

  it("asks before it loses a rule that was picked for it alone", async () => {
    await editThe29th()
    await elsewhere("10-29", deletion, "this")
    await said(/n’existe plus/)
    await pickRepeat(/^Toutes les semaines/)
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    const save = await button("Enregistrer")
    save.focus()
    await userEvent.keyboard("{Escape}")
    expect(await said("Abandonner les modifications ?")).toBeVisible()
  })

  it("closes at once when nothing was typed", async () => {
    await editThe29th()
    await elsewhere("10-29", deletion, "this")
    await said(/n’existe plus/)
    await userEvent.keyboard("{Escape}")
    await formIsClosed()
  })
})

describe("the page of a custom rule", () => {
  it("shows no date after the end that is picked", async () => {
    await addSeries()
    await typeTimes("2")
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    const page = screen.getByRole("form")
    expect(page).toHaveTextContent("Toutes les semaines, le lundi et le jeudi")
    expect(page).toHaveTextContent("jeu. 15 oct., lun. 19 oct.")
    expect(page).not.toHaveTextContent("jeu. 22 oct.")
    await click("Appliquer")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates()).toHaveLength(2)
  })
})
