import { act, configure, screen, waitFor, within } from "@testing-library/react"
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
import { renderWithProviders } from "@/test/render"
import { readIsRepeatOffered } from "../../data/repeatServerFns"
import { workspaceActions } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import {
  field,
  fill,
  formIsClosed,
  noRepeatLine,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import { SeriesPage } from "../../testing/SeriesPage"
import {
  ALL_DATES,
  button,
  click,
  openDate,
  openThe29th,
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
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"

// "Répéter" in the form, behind its switch, with the real store and the real rules.

vi.mock("../../data/repeatServerFns", () => ({ readIsRepeatOffered: vi.fn() }))
const switchIs = vi.mocked(readIsRepeatOffered)

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

let otherTab: WorkspaceBackend
const said = (text: string | RegExp) => screen.findByText(text)
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

/** Vitest gives the design system an i18next without its texts. */
const more = () => screen.getByRole("button", { name: "stepper.increase" })
const options = async () => {
  await userEvent.click(await repeatLine())
  const all = await screen.findAllByRole("option")
  return all.map((option) => option.textContent)
}

/** The filled form of "Basket", on Thursday 15 October 2026 at 18:30. */
const openNew = async (title = "Basket") => {
  renderWithProviders(<SeriesPage day="2026-10-12" />)
  await click("New event")
  await screen.findByRole("dialog")
  await userEvent.type(field("Titre"), title)
  await fill("Heure de début", "18:30")
}
const openEdit = async (...at: Parameters<typeof openDate>) => {
  await openDate(...at)
  await click("Modifier")
  await screen.findByLabelText("Titre")
}
const openEditOfThe29th = async () => {
  await openThe29th()
  await click("Modifier")
  await screen.findByLabelText("Titre")
}
const store = (...events: Parameters<typeof storeSeries>[1]["rows"] & object) =>
  act(() => storeSeries(otherTab, { rows: events }))
const storeBasket = () =>
  act(() =>
    storeSeries(otherTab, {
      rows: [BASKET, ON_FRIDAY],
      marks: [hideDate("2026-11-05")],
    }),
  )

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  switchIs.mockReset().mockResolvedValue(true)
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  return () => vi.useRealTimers()
})

describe("the switch", () => {
  it("is asked before the form opens", async () => {
    renderWithProviders(<SeriesPage day="2026-10-12" />)
    await waitFor(() => expect(switchIs).toHaveBeenCalledOnce())
  })

  it.each<[name: string, answer: () => Promise<boolean>]>([
    ["closed", () => Promise.resolve(false)],
    ["unreachable", () => Promise.reject(new Error("offline"))],
    ["not known yet", () => new Promise(() => {})],
  ])(
    "shows no line while it is %s, and the event is saved",
    async (_, answer) => {
      switchIs.mockImplementation(answer)
      await openNew()
      expect(noRepeatLine()).toBeNull()
      expect(document.body).not.toHaveTextContent(/répét/i)
      await click("Enregistrer")
      await isClosed()
      expect(storedEvents()).toMatchObject([{ title: "Basket" }])
      expect(storedEvents()[0]?.repeat ?? null).toBeNull()
    },
  )

  it("leaves a series that exists as it can be, while it is closed", async () => {
    switchIs.mockResolvedValue(false)
    await storeBasket()
    await store(DENTIST)
    await openEditOfThe29th()
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await pickRepeat(/^Jamais/)
    // Another choice can still be taken before it is saved.
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await click("Enregistrer")
    await screen.findByText("Supprimer les dates suivantes ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toEqual([
      ...ALL_DATES.slice(0, 2),
      "10-27 10:00 Dentiste",
      ALL_DATES[2],
    ])
  })

  it("hides the line of an event without a rule, next to a series", async () => {
    switchIs.mockResolvedValue(false)
    await storeBasket()
    await store(DENTIST)
    await openEdit("2026-10-26", "Mardi 27 octobre")
    expect(noRepeatLine()).toBeNull()
  })

  it("answers late without a move of the focus, and then stays", async () => {
    let answer = (_: boolean) => {}
    switchIs.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    await openNew()
    await userEvent.click(field("Lieu"))
    await userEvent.keyboard("Gym")
    expect(noRepeatLine()).toBeNull()
    await act(() => {
      answer(true)
      return Promise.resolve()
    })
    expect(await repeatLine()).toHaveTextContent("Jamais")
    expect(field("Lieu")).toHaveFocus()
    await userEvent.keyboard("nase")
    expect(field("Lieu")).toHaveValue("Gymnase")
  })
})

describe("the choices of the line", () => {
  it("say what each one means for this event", async () => {
    await openNew()
    expect(await options()).toEqual([
      "Jamais ",
      "Tous les jours ",
      "Du lundi au vendredi ",
      "Toutes les semaines jeudi",
      "Toutes les 2 semaines jeudi",
      "Tous les mois le 15",
      "Tous les ans 15 octobre",
      "Personnaliser… ",
    ])
  })

  it("leave out the days of the week for an event of a Saturday", async () => {
    await openNew()
    await fill("Date de début", "2026-10-17")
    expect((await options()).join()).not.toContain("vendredi")
  })

  it("repeat an event every week in two clicks", async () => {
    await openNew()
    await userEvent.click(await repeatLine())
    await userEvent.click(
      screen.getByRole("option", { name: /^Toutes les semaines/ }),
    )
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await waitFor(async () => expect(await repeatLine()).toHaveFocus())
    await click("Enregistrer")
    await isClosed()
    expect(storedEvents()).toMatchObject([
      {
        time: { start: "2026-10-15T16:30:00.000Z" },
        repeat: {
          from: "2026-10-15",
          shift: 0,
          every: 1,
          unit: "week",
          weekdays: null,
          until: null,
          zone: "Europe/Paris",
        },
        partOf: null,
      },
    ])
  })

  it("follow the day of the start, and days picked by hand stay", async () => {
    await openNew()
    await pickRepeat(/^Toutes les semaines/)
    await fill("Date de début", "2026-10-16")
    expect(await repeatLine()).toHaveTextContent("Tous les vendredis")
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    await click("Appliquer")
    expect(await repeatLine()).toHaveTextContent(
      "Toutes les semaines, lun. et ven.",
    )
    await fill("Date de début", "2026-10-15")
    expect(await repeatLine()).toHaveTextContent(
      "Toutes les semaines, lun. et ven.",
    )
    expect(
      await said("Le premier événement sera le ven. 16 octobre 2026."),
    ).toBeVisible()
    await click("Enregistrer")
    await isClosed()
    expect(shownDates().slice(0, 3)).toEqual([
      "10-16 18:30 Basket",
      "10-19 18:30 Basket",
      "10-23 18:30 Basket",
    ])
  })

  // In Paris the clocks skip 02:30 that Sunday, so the stored hours are those of 4 April.
  it("show the first event, also when the clocks skip its hour", async () => {
    await openNew()
    await fill("Date de début", "2027-03-27")
    await fill("Heure de début", "02:30")
    await pickRepeat(/^Personnaliser/)
    await click("Dimanche")
    await click("Samedi")
    await click("Appliquer")
    expect(
      await said("Le premier événement sera le dim. 28 mars 2027."),
    ).toBeVisible()
    await click("Enregistrer")
    await isClosed()
    expect(
      await screen.findByRole("region", { name: "Dimanche 28 mars 2027" }),
    ).toHaveTextContent("Basket")
  })

  it.each([
    ["2027-01-29", /^Tous les mois/, "Les mois sans 29 sont ignorés."],
    ["2027-01-30", /^Tous les mois/, "Les mois sans 30 sont ignorés."],
    ["2027-01-31", /^Tous les mois/, "Les mois sans 31 sont ignorés."],
    [
      "2028-02-29",
      /^Tous les ans/,
      "Les années sans 29 février sont ignorées.",
    ],
  ])("say which ones are left out from %s on", async (start, choice, words) => {
    await openNew()
    await fill("Date de début", start)
    await pickRepeat(choice)
    expect(await said(words)).toBeVisible()
  })

  it("are asked about before the form loses them", async () => {
    await storeBasket()
    await openEditOfThe29th()
    await pickRepeat(/^Tous les mois/)
    await click("Annuler")
    const question = await screen.findByRole("dialog", {
      name: "Abandonner les modifications ?",
    })
    await userEvent.click(
      within(question).getByRole("button", { name: /^Continuer/ }),
    )
    await waitFor(() => expect(question).not.toBeVisible())
    // Back as it was: there is nothing to lose.
    await pickRepeat(/^Toutes les semaines/)
    await click("Annuler")
    await waitFor(() => expect(screen.queryByLabelText("Titre")).toBeNull())
    expect(shownDates()).toEqual(ALL_DATES)
  })
})

describe("the end", () => {
  const openWeekly = async () => {
    await openNew()
    await pickRepeat(/^Toutes les semaines/)
  }

  it("is a day three months later, and says what it gives", async () => {
    await openWeekly()
    await click("À une date")
    expect(field("Jusqu’au")).toHaveValue("2027-01-15")
    const words = () => field("Jusqu’au").closest("[class]")?.ownerDocument.body
    expect(words()).toHaveTextContent(
      "14 événements · Dernière date : jeu. 14 janvier 2027",
    )
    await fill("Jusqu’au", "2026-12-17")
    expect(words()).toHaveTextContent("10 événements")
    expect(words()).not.toHaveTextContent("Dernière date")
    await click("Enregistrer")
    await isClosed()
    expect(storedEvents()[0]?.repeat).toMatchObject({ until: "2026-12-17" })
  })

  it("is a number of times, counted from the first date", async () => {
    await openWeekly()
    await click("Nombre de fois")
    expect(await said("jeu. 17 décembre 2026")).toBeVisible()
    await userEvent.click(more())
    expect(await said("jeu. 24 décembre 2026")).toBeVisible()
    await click("Enregistrer")
    await isClosed()
    expect(shownDates()).toHaveLength(11)
  })

  it("keeps the form while it holds no whole date", async () => {
    await openWeekly()
    await click("À une date")
    await userEvent.clear(field("Jusqu’au"))
    await click("Enregistrer")
    expect(await said("Indiquez une date.")).toBeVisible()
    expect(field("Jusqu’au")).toHaveFocus()
    expect(storedEvents()).toEqual([])
    await userEvent.type(field("Jusqu’au"), "2026-10-14")
    expect(await said("La fin doit être après le début.")).toBeVisible()
    await userEvent.keyboard("{Enter}")
    expect(storedEvents()).toEqual([])
    await fill("Jusqu’au", "2026-10-15")
    await click("Enregistrer")
    await isClosed()
    expect(shownDates()).toEqual(["10-15 18:30 Basket"])
  })

  it("asks for a smaller number when its last date is after 2199", async () => {
    await openNew()
    await pickRepeat(/^Tous les ans/)
    await click("Nombre de fois")
    await userEvent.clear(screen.getByLabelText("Nombre de fois"))
    await userEvent.type(screen.getByLabelText("Nombre de fois"), "365")
    expect(await said("Choisissez un nombre plus petit.")).toBeVisible()
    await click("Enregistrer")
    expect(
      screen.getByRole("textbox", { name: "Nombre de fois" }),
    ).toHaveFocus()
    expect(storedEvents()).toEqual([])
  })

  it("counts no date that was deleted, from the date that is open", async () => {
    await storeBasket()
    await openEditOfThe29th()
    expect(await said("7 événements")).toBeVisible()
    await click("Nombre de fois")
    // Ten from 29 October on, without 5 November.
    expect(await said("jeu. 7 janvier 2027")).toBeVisible()
  })

  it("comes at the earliest on the day of this date, moved alone", async () => {
    await storeBasket()
    await openEdit("2026-10-19", "Vendredi 23 octobre")
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await click("À une date")
    expect(field("Jusqu’au")).toHaveAttribute("min", "2026-10-23")
    await fill("Jusqu’au", "2026-10-22")
    expect(await said("La fin doit être après le début.")).toBeVisible()
  })

  it("says when nothing is left, and saves nothing", async () => {
    await openWeekly()
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    await click("Jeudi")
    await click("Appliquer")
    await click("À une date")
    await fill("Jusqu’au", "2026-10-16")
    expect(
      await said(
        "Aucune date avec cette répétition. Changez les jours ou la fin.",
      ),
    ).toBeVisible()
    await click("Enregistrer")
    await waitFor(async () => expect(await repeatLine()).toHaveFocus())
    expect(storedEvents()).toEqual([])
  })

  it("has again the day and the number that were given", async () => {
    await openWeekly()
    await click("À une date")
    await fill("Jusqu’au", "2026-12-18")
    await click("Nombre de fois")
    await userEvent.click(more())
    expect(field("Nombre de fois")).toHaveValue("11")
    await click("Jamais")
    await click("À une date")
    expect(field("Jusqu’au")).toHaveValue("2026-12-18")
    await click("Nombre de fois")
    expect(field("Nombre de fois")).toHaveValue("11")
  })

  describe("with the classes of the student", () => {
    const LAST = "Jusqu’au dernier cours, le 18\u00a0déc.\u00a02026"
    const syncUntil = (start: string) =>
      act(() =>
        workspaceActions.applySyncResults(
          [makeSynced("l3", "L3", [makeEventData({ start, end: start })])],
          "2026-10-14T08:00:00.000Z",
        ),
      )

    it("is the day of the last one with one press", async () => {
      await act(() => workspaceActions.addCalendar({ token: "l3", name: "L3" }))
      await syncUntil("2026-12-18T09:00:00.000Z")
      await openWeekly()
      expect(screen.queryByRole("button", { name: LAST })).toBeNull()
      await click("À une date")
      await click(LAST)
      expect(field("Jusqu’au")).toHaveValue("2026-12-18")
      expect(screen.queryByRole("button", { name: LAST })).toBeNull()
      expect(await button("À une date")).toHaveFocus()
    })

    it("is not offered under the end that a series has", async () => {
      await act(() => workspaceActions.addCalendar({ token: "l3", name: "L3" }))
      await syncUntil("2027-02-05T09:00:00.000Z")
      await storeBasket()
      await openEditOfThe29th()
      expect(field("Jusqu’au")).toHaveValue("2026-12-17")
      expect(screen.queryByRole("button", { name: /dernier cours/ })).toBeNull()
    })

    it("is not offered when the school gives the next weeks only", async () => {
      await act(() => workspaceActions.addCalendar({ token: "l3", name: "L3" }))
      await syncUntil("2026-11-11T09:00:00.000Z")
      await openWeekly()
      await click("À une date")
      expect(screen.queryByRole("button", { name: /dernier cours/ })).toBeNull()
    })
  })
})

describe("the custom page", () => {
  it("gives a rule of its own, and says its next dates", async () => {
    await openNew()
    await pickRepeat(/^Personnaliser/)
    expect(await said("Répétition personnalisée")).toBeVisible()
    expect(await said("Basket · jeu. 15 oct.")).toBeVisible()
    const number = screen.getByRole("textbox", { name: "Répéter toutes les" })
    expect(number).toHaveFocus()
    await userEvent.keyboard("2")
    await click("Lundi")
    expect(
      await said("Toutes les 2 semaines, le lundi et le jeudi"),
    ).toBeVisible()
    expect(await said(/^Prochaines dates/)).toHaveTextContent(
      "Prochaines dates : jeu. 15 oct., lun. 26 oct., jeu. 29 oct.",
    )
    await click("Appliquer")
    expect(await repeatLine()).toHaveTextContent(
      "Toutes les 2 semaines, lun. et jeu.",
    )
    expect(await repeatLine()).toHaveFocus()
    // Picked already, it opens its page again.
    await pickRepeat(/^Personnaliser/)
    expect(await button("Lundi")).toHaveAttribute("aria-pressed", "true")
    expect(
      screen.getByRole("textbox", { name: "Répéter toutes les" }),
    ).toHaveValue("2")
  })

  it("says the years of the next dates when there are several", async () => {
    await openNew()
    await fill("Date de début", "2026-12-24")
    await pickRepeat(/^Personnaliser/)
    expect(await said(/^Prochaines dates/)).toHaveTextContent(
      "Prochaines dates : jeu. 24 déc. 2026, jeu. 31 déc. 2026, jeu. 7 janv. 2027",
    )
  })

  it("changes nothing when it is left", async () => {
    await openNew()
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    await click("Annuler")
    expect(await repeatLine()).toHaveTextContent("Jamais")
    expect(await repeatLine()).toHaveFocus()
    expect(field("Titre")).toHaveValue("Basket")
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    await userEvent.keyboard("{Escape}")
    expect(await repeatLine()).toHaveTextContent("Jamais")
  })

  it("holds the rule of an event that no choice of the menu has", async () => {
    const repeat = { ...BASKET.repeat, every: 3, weekdays: [2, 4] }
    await store({ ...BASKET, repeat })
    await openEdit("2026-10-12", "Jeudi 15 octobre")
    expect(await repeatLine()).toHaveTextContent(
      "Toutes les 3 semaines, mar. et jeu.",
    )
    await userEvent.click(await repeatLine())
    expect(
      await screen.findByRole("option", { name: /^Personnaliser/ }),
    ).toHaveAttribute("aria-selected", "true")
  })
})
