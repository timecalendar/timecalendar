import { act, configure, screen, waitFor } from "@testing-library/react"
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
import {
  deletion,
  edit as editSeries,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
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
import { tileOn } from "../../testing/SeriesPage"
import {
  button,
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, storeSeries } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// The date of the form goes away while its series stays: another tab deletes it, or gives
// the series other days. The practice is on every Thursday from 15 October to 17 December
// 2026, ten times, and the form is the one of the 29th.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const ALONE =
  "Cet événement n’existe plus, mais d’autres dates sont toujours là. Enregistrez-le pour l’ajouter de nouveau."

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."

let otherTab: WorkspaceBackend
const write: Write = (work) => writeWorkspace(otherTab, work)
type Row = typeof BASKET
type Edit = Parameters<typeof editSeries>[2]

/** Opens the form of a date of the series. */
const editDate = async (
  week: Parameters<typeof openDate>[0],
  tile: string,
  row: Row = BASKET,
) => {
  await act(() => storeSeries(otherTab, { rows: [row] }))
  await openDate(week, tile)
  await click("Modifier")
  await repeatLine()
}
const editThe29th = (repeat: Partial<Row["repeat"]> = {}) =>
  editDate("2026-10-26", "Jeudi 29 octobre", {
    ...BASKET,
    repeat: { ...BASKET.repeat!, ...repeat },
  })

const elsewhere = (day: string, what: Edit, answer: "this" | "all") =>
  act(() => editSeries(write, day, what, answer))
const isGoneAlone = async () => {
  expect(await screen.findByRole("alert")).toHaveTextContent(ALONE)
}
/** Gives the undo of the other tab. */
const loseIt = async (day = "10-29") => {
  const undo = await elsewhere(day, deletion, "this")
  await isGoneAlone()
  return undo
}
const everyTwoWeeks: Edit = (form) => ({
  do: "change",
  form: { opened: form, saved: form, zone: "Europe/Paris" },
  repeat: { every: 2, unit: "week" },
})

const applyCustom = async (...days: string[]) => {
  await pickRepeat(/^Personnaliser/)
  for (const day of days) await click(day)
  await click("Appliquer")
}
const everySevenDays = async () => {
  await pickRepeat(/^Personnaliser/)
  await userEvent.click(screen.getByRole("combobox", { name: "Unité" }))
  await userEvent.click(await screen.findByRole("option", { name: /^jour/ }))
  const every = screen.getByRole("textbox", { name: /^Répéter tous/ })
  await userEvent.clear(every)
  await userEvent.type(every, "7")
}
const typeTimes = async (times: string) => {
  await click("Nombre de fois")
  await userEvent.clear(field("Nombre de fois"))
  await userEvent.type(field("Nombre de fois"), times)
}
const saveIt = async () => {
  await click("Enregistrer")
  await formIsClosed()
}
const escape = async () => {
  const save = await button("Enregistrer")
  save.focus()
  await userEvent.keyboard("{Escape}")
}
const seriesCount = () => storedEvents().filter(({ repeat }) => repeat).length

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe.each<[what: string, pick: () => Promise<unknown>]>([
  ["nothing", () => Promise.resolve()],
  ["the custom rule as it was", () => applyCustom()],
  [
    "another rule, taken back",
    async () => {
      await pickRepeat(/^Tous les jours/)
      await pickRepeat(/^Toutes les semaines/)
    },
  ],
  ["every day", () => pickRepeat(/^Tous les jours/)],
  ["Jamais", () => pickRepeat(/^Jamais/)],
  ["the same end", () => fill("Jusqu’au", "2026-12-17")],
  ["another end", () => typeTimes("4")],
])("what was picked before: %s", (_, pick) => {
  it("is not saved with the date, which comes back alone", async () => {
    await editThe29th()
    const before = shownDates()
    await pick()
    await loseIt()
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await saveIt()
    expect(shownDates()).toEqual(before)
    expect(seriesCount()).toBe(1)
  })

  it("is not asked about when the form closes", async () => {
    await editThe29th()
    await pick()
    await loseIt()
    await escape()
    await formIsClosed()
  })
})

describe("the series that stays", () => {
  it("is not doubled by its own day, picked on a date that moves", async () => {
    await editThe29th()
    await fill("Date de début", "2026-10-30")
    await applyCustom("Jeudi", "Vendredi")
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await loseIt()
    await saveIt()
    expect(shownDates()).toHaveLength(10)
    expect(shownDates()).toContain("10-30 18:30 Basket")
    expect(seriesCount()).toBe(1)
  })

  it("is not doubled in New York, seen from Paris", async () => {
    const time = {
      start: "2026-10-15T23:30:00.000Z",
      end: "2026-10-16T00:30:00.000Z",
    }
    const repeat = { ...BASKET.repeat!, zone: "America/New_York" }
    await editDate("2026-10-19", "Vendredi 23 octobre", {
      ...BASKET,
      time,
      repeat,
    })
    const before = shownDates()
    await everySevenDays()
    await click("Appliquer")
    await loseIt("10-22")
    await saveIt()
    expect(shownDates()).toEqual(before)
    expect(seriesCount()).toBe(1)
  })

  it("is not doubled when it took the picked rule meanwhile", async () => {
    await editThe29th()
    await pickRepeat(/^Toutes les 2 semaines/)
    await elsewhere("10-15", everyTwoWeeks, "all")
    const before = shownDates()
    await loseIt()
    await saveIt()
    expect(shownDates()).toEqual(before)
    expect(seriesCount()).toBe(1)
  })

  it("is not doubled when it has other days", async () => {
    await editDate("2026-10-19", "Jeudi 22 octobre")
    await elsewhere("10-15", everyTwoWeeks, "all")
    await isGoneAlone()
    const others = shownDates()
    await saveIt()
    expect(shownDates()).toEqual([...others, "10-22 18:30 Basket"].sort())
    expect(seriesCount()).toBe(1)
  })
})

describe("what is open under Répéter", () => {
  const isBackOnTheForm = async () => {
    await isGoneAlone()
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
    expect(await repeatLine()).toHaveTextContent("Jamais")
    expect(await repeatLine()).toHaveFocus()
    expect(await button("Enregistrer")).toBeVisible()
  }

  it("closes: the menu", async () => {
    await editThe29th()
    await userEvent.click(await repeatLine())
    await screen.findByRole("listbox")
    // A click on it while it goes away: see the test in a real browser.
    await loseIt()
    await isBackOnTheForm()
  })

  it("closes: the page of a custom rule", async () => {
    await editThe29th()
    await pickRepeat(/^Personnaliser/)
    await click("Lundi")
    await loseIt()
    await isBackOnTheForm()
    expect(screen.queryByRole("button", { name: "Appliquer" })).toBeNull()
  })

  it("closes: the page of the choices, on a phone", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({
      media,
      matches: media.includes("max-width"),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }))
    await editThe29th()
    await userEvent.click(await repeatLine())
    await screen.findByRole("option", { name: "Jamais" })
    expect(screen.queryByRole("button", { name: "Enregistrer" })).toBeNull()
    await loseIt()
    await isBackOnTheForm()
  })

  it("gives the focus back from the fields of the end", async () => {
    await editThe29th()
    await typeTimes("4")
    expect(field("Nombre de fois")).toHaveFocus()
    await loseIt()
    await isBackOnTheForm()
  })

  it("keeps the focus where the student types", async () => {
    await editThe29th()
    await userEvent.click(field("Titre"))
    await loseIt()
    expect(field("Titre")).toHaveFocus()
  })
})

describe("the form of a date that is gone", () => {
  it("keeps what was typed, and asks before it loses it", async () => {
    await editThe29th()
    await fill("Titre", "Match")
    await fill("Lieu", "Stade")
    await fill("Notes", "Maillot rouge")
    await fill("Date de début", "2026-10-30")
    await fill("Heure de début", "19:00")
    await pickRepeat(/^Tous les jours/)
    await loseIt()
    expect(field("Titre")).toHaveValue("Match")
    expect(field("Lieu")).toHaveValue("Stade")
    expect(field("Notes")).toHaveValue("Maillot rouge")
    expect(field("Date de début")).toHaveValue("2026-10-30")
    expect(field("Heure de début")).toHaveValue("19:00")
    await escape()
    expect(
      await screen.findByText("Abandonner les modifications ?"),
    ).toBeVisible()
    await click("Continuer la modification")
    await questionTakesAnswers()
    await saveIt()
    expect(shownDates()).toContain("10-30 19:00 Match")
    expect(shownDates()).toHaveLength(10)
  })

  it.each([
    ["in the menu", () => pickRepeat(/^Toutes les semaines/)],
    ["on its page", () => applyCustom()],
  ])("keeps a rule that is picked after, %s", async (_, pick) => {
    await editThe29th()
    await typeTimes("4")
    await loseIt()
    await pick()
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    expect(await button("Jamais")).toHaveAttribute("aria-pressed", "true")
    await escape()
    await screen.findByText("Abandonner les modifications ?")
    await click("Continuer la modification")
    await questionTakesAnswers()
    await typeTimes("3")
    await saveIt()
    expect(storedEvents()).toMatchObject([
      { repeat: { until: "2026-12-17" } },
      { repeat: { from: "2026-10-29", until: "2026-11-12" } },
    ])
  })

  it("saves nothing once the deletion is undone, and can be opened again", async () => {
    await editThe29th()
    const before = shownDates()
    const undo = await loseIt()
    await fill("Titre", "Match")
    await act(() => write(undo))
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(CHANGED),
    )
    await click("Enregistrer")
    await screen.findByText(/^Cet événement a changé entre-temps\./)
    expect(shownDates()).toEqual(before)
    expect(field("Titre")).toHaveValue("Match")

    await escape()
    await click("Abandonner")
    await formIsClosed()
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await click("Modifier")
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
    await fill("Titre", "Match")
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await formIsClosed()
    expect(shownDates()).toHaveLength(10)
    expect(shownDates()).toContain("10-29 18:30 Match")
    expect(seriesCount()).toBe(1)
  })

  it("comes back from a question that was open, and writes nothing", async () => {
    await editThe29th()
    await pickRepeat(/^Tous les jours/)
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await questionTakesAnswers()
    await elsewhere("10-29", deletion, "this")
    const others = shownDates()
    await userEvent.keyboard("{Enter}")
    await isGoneAlone()
    expect(await button("Enregistrer")).toBeVisible()
    expect(await repeatLine()).toHaveTextContent("Jamais")
    expect(shownDates()).toEqual(others)
  })

  it("says something else when no date is left", async () => {
    await editThe29th()
    await elsewhere("10-29", deletion, "all")
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /^Cet événement n’existe plus\. Enregistrez-le pour l’ajouter de nouveau\.$/,
    )
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")
  })
})

describe("an event that showed once, and that another place made repeat", () => {
  // An account brings all of it at once: the rule, the cut on 5 November under another id,
  // and the deletion of what was before.
  const LATER: Row = {
    ...BASKET,
    id: "later",
    time: {
      start: "2026-11-05T17:30:00.000Z",
      end: "2026-11-05T19:00:00.000Z",
    },
    repeat: { ...BASKET.repeat!, from: "2026-11-05" },
    partOf: { event: BASKET.id, day: "2026-11-05" },
  }

  // "Jamais" leaves the first date alone, with the name that it had.
  const OLDER = { event: "older", day: "2026-10-29" } as const

  it.each<[string, () => Promise<unknown>, Row["partOf"]]>([
    ["nothing", () => Promise.resolve(), null],
    ["every week", () => pickRepeat(/^Toutes les semaines/), null],
    [
      "every week, after an older series,",
      () => pickRepeat(/^Toutes les semaines/),
      OLDER,
    ],
  ])("comes back alone, with %s picked before", async (_, pick, partOf) => {
    await editDate("2026-10-26", "Jeudi 29 octobre", {
      ...BASKET,
      time: {
        start: "2026-10-29T17:30:00.000Z",
        end: "2026-10-29T19:00:00.000Z",
      },
      repeat: null,
      partOf,
    })
    await pick()
    await act(() =>
      write(async (tx) => {
        await tx.remove("personalEvents", BASKET.id)
        await tx.add("personalEvents", LATER)
      }),
    )
    const others = shownDates()
    expect(others).toHaveLength(7)
    await isGoneAlone()
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await saveIt()
    expect(shownDates()).toEqual(["10-29 18:30 Basket", ...others])
    expect(seriesCount()).toBe(1)
  })
})
