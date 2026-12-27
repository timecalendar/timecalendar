import "fake-indexeddb/auto"
import { configure, screen, waitFor } from "@testing-library/react"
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
import { storeContent } from "../../../sync/testing/seriesContent"
import {
  BASKETS,
  cutTwice,
  deletion,
  edit,
  linesOf,
  moveBy,
  named,
  read,
  requestOn,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { addTask } from "../../store/taskEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import {
  field as formField,
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import { tileOn } from "../../testing/SeriesPage"
import {
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { makeEventData } from "../../testing/workspace"

// Two devices each cut the series on 29 October: Handball on Thursday 29, and Swimming on
// Wednesday 28. Their dates have the same names until the first edit of one of them, which
// makes each part a series of its own. The form of Handball on the 29th is open then.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })
beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

const ALONE =
  "Cet événement n’existe plus, mais d’autres dates sont toujours là. Enregistrez-le pour l’ajouter de nouveau."

const BASKET_DATES = named(["10-15", "10-22"])
const SWIMMING_DATES = named(["10-28", "11-04", "11-11"], "Swimming")
const lines = () =>
  linesOf(seriesContentOf(useWorkspaceStore.getState())).toSorted()
const shows = (...dates: string[]) =>
  waitFor(() => expect(lines()).toEqual([...BASKET_DATES, ...dates].sort()))
const partsNow = () =>
  Object.fromEntries(
    storedEvents()
      .filter(({ repeat }) => repeat)
      .map(({ title, partOf }) => [title, partOf ?? null]),
  )
/** On the first date of a part, a new rule asks only to confirm. */
const RULE = "a new rule"
const save = async (answer?: string) => {
  await click("Enregistrer")
  if (answer === RULE) await screen.findByText("Modifier tous les événements ?")
  else if (answer)
    await userEvent.click(await screen.findByRole("radio", { name: answer }))
  if (answer) {
    await questionTakesAnswers()
    await click(answer === RULE ? "Modifier" : "Enregistrer")
  }
  await formIsClosed()
}

describe.each(OTHER_PLACES)("two parts of one day, %s", (_name, open) => {
  let place: Awaited<ReturnType<typeof openElsewhere>>
  beforeEach(async () => {
    toast.dismiss()
    place = await openElsewhere(open)
    await place.elsewhere(() => place.write(storeContent(BASKETS)))
    await place.elsewhere(() => cutTwice(place.write))
    await openDate("2026-10-26", "Jeudi 29 octobre")
  })
  const openForm = async () => {
    await click("Modifier")
    await repeatLine()
  }
  /** The first edit of a part, by the other place. */
  const elsewhere = async (
    day: string,
    what: Parameters<typeof edit>[2],
    answer: "this" | "all",
  ) => {
    expect(Object.values(partsNow())).toContainEqual({
      event: "basket",
      day: "2026-10-29",
    })
    await place.elsewhere(() => edit(place.write, day, what, answer))
    expect(partsNow()).toMatchObject({ Basket: null, Swimming: null })
  }

  describe("that separate while the form is open", () => {
    beforeEach(openForm)

    it.each([
      { answer: "Cet événement", titles: ["Match", "Handball", "Handball"] },
      { answer: "Tous les événements", titles: ["Match", "Match", "Match"] },
    ])("leave it on its own date, for “$answer”", async (example) => {
      await fill("Titre", "Match")
      await elsewhere("11-04", deletion, "this")
      expect(screen.queryByRole("alert")).toBeNull()
      await save(example.answer)
      const days = ["10-29", "11-05", "11-12"]
      await shows(
        ...SWIMMING_DATES.filter((line) => !line.startsWith("11-04")),
        ...days.map((day, at) => `${day} ${example.titles[at]}`),
      )
    })

    it("leave its new rule to its own part", async () => {
      await pickRepeat(/^Toutes les 2 semaines/)
      await elsewhere("11-05", moveBy(1), "this")
      expect(screen.queryByRole("alert")).toBeNull()
      await save(RULE)
      const now = lines()
      expect(now).toEqual(expect.arrayContaining(SWIMMING_DATES))
      expect(now).toContain("10-29 Handball")
      expect(now).toContain("11-12 Handball")
      expect(now).not.toContain("11-05 Handball")
    })

    it.each([
      { deleted: "this", left: named(["11-05", "11-12"], "Handball") },
      { deleted: "all", left: [] },
    ] as const)(
      "say that it is gone when it is deleted ($deleted), and it comes back alone",
      async ({ deleted, left }) => {
        await fill("Titre", "Match")
        await elsewhere("10-29", deletion, deleted)
        expect(await screen.findByRole("alert")).toHaveTextContent(ALONE)
        expect(await repeatLine()).toHaveTextContent("Jamais")
        await save()
        await shows(...SWIMMING_DATES, ...left, "10-29 Match")
      },
    )

    it("leave a question about it open, and its answer is for its own part", async () => {
      await fill("Titre", "Match")
      await click("Enregistrer")
      const answer = await screen.findByRole("radio", {
        name: "Tous les événements",
      })
      await elsewhere("11-04", deletion, "this")
      await questionTakesAnswers()
      await userEvent.click(answer)
      await click("Enregistrer")
      await formIsClosed()
      await shows(
        ...SWIMMING_DATES.filter((line) => !line.startsWith("11-04")),
        ...named(["10-29", "11-05", "11-12"], "Match"),
      )
    })
  })

  describe("a text typed on one of them, that could not be saved", () => {
    const field = () => screen.getByRole("textbox", { name: "Nouvelle tâche" })
    const typed = () =>
      screen.queryByRole<HTMLTextAreaElement>("textbox", {
        name: "Nouvelle tâche",
      })?.value ?? ""
    const isClosed = () =>
      waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    const lookAt = async (day: string, title: string) => {
      await userEvent.click(tileOn(day))
      expect(await screen.findByRole("dialog")).toHaveTextContent(title)
      const text = typed()
      // Closing would save it.
      const refused = vi
        .spyOn(workspaceActions, "addTask")
        .mockResolvedValue(null)
      await click("sheet.close")
      await isClosed()
      refused.mockRestore()
      return text
    }

    it.each([
      {
        by: "a new rule for all",
        change: () => pickRepeat(/^Toutes les 2 semaines/),
        answer: RULE,
        day: "Jeudi 29 octobre",
      },
      {
        by: "a new title for this date",
        change: () => fill("Titre", "Handball final"),
        answer: "Cet événement",
        day: "Jeudi 29 octobre",
      },
      {
        by: "another day",
        change: () => fill("Date de début", "2026-10-30"),
        answer: "Cet événement",
        day: "Vendredi 30 octobre",
      },
    ])("goes with it through the form: $by", async (example) => {
      await click("Ajouter une tâche")
      const refused = vi
        .spyOn(workspaceActions, "addTask")
        .mockResolvedValue(null)
      await userEvent.type(field(), "Shoes{Enter}")
      await waitFor(() => expect(refused).toHaveBeenCalled())
      await waitFor(() => expect(typed()).toBe("Shoes"))
      await openForm()
      await example.change()
      await save(example.answer)
      await place.settle()
      expect(partsNow()).toMatchObject({ Basket: null, Swimming: null })
      await waitFor(() => expect(typed()).toBe("Shoes"))
      await click("sheet.close")
      await isClosed()
      refused.mockRestore()

      expect(await lookAt("Mercredi 28 octobre", "Swimming")).toBe("")
      expect(await lookAt(example.day, "Handball")).toBe("Shoes")
      expect(await lookAt("Mercredi 28 octobre", "Swimming")).toBe("")
      expect(useWorkspaceStore.getState().tasks).toEqual([])
    })
  })
})

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."

/** As the details of the other place: its first task gives a date an event of its own. */
const giveTask = async (write: Write, day: string) => {
  const on = await requestOn(write, day, deletion)
  const start = on.shownAt.toISOString()
  const event = {
    ...makeEventData({ start, end: start }),
    personalId: on.event,
  }
  await write(addTask(event, "Water", undefined, on))
}
const giveTitle = (write: Write, day: string) =>
  edit(
    write,
    day,
    (opened) => ({
      do: "change",
      form: {
        opened,
        saved: { ...opened, title: "Final" },
        zone: "Europe/Paris",
      },
    }),
    "this",
  )
/** Its part is stopped, repeats again, and comes back from a deletion under another id. */
const makeAgain = async (write: Write, day: string) => {
  const weekly = { every: 1, unit: "week", zone: "Europe/Paris" } as const
  const repeat = (rule: typeof weekly | null, answer: "this" | "following") =>
    edit(
      write,
      day,
      (opened) => ({
        do: "change",
        form: { opened, saved: opened, zone: "Europe/Paris" },
        repeat: rule,
      }),
      answer,
    )
  await repeat(null, "following")
  await repeat(weekly, "this")
  const undo = await edit(write, day, deletion, "all")
  await write(undo)
}

type EditElsewhere = {
  what: string
  /** Two days later. */
  moves: boolean
  change: (write: Write, day: string) => Promise<unknown>
}

describe.each(OTHER_PLACES)("a date of two parts, %s", (name, open) => {
  const PARTS = [
    {
      part: "Handball",
      day: "10-29",
      tile: "Jeudi 29 octobre",
      later: "10-31",
    },
    {
      part: "Swimming",
      day: "10-28",
      tile: "Mercredi 28 octobre",
      later: "10-30",
    },
  ]
  const EDITS: EditElsewhere[] = [
    { what: "gets a task", moves: false, change: giveTask },
    { what: "gets another title", moves: false, change: giveTitle },
    {
      what: "goes to another day",
      moves: true,
      change: (write, day) => edit(write, day, moveBy(2), "this"),
    },
  ]
  const cases = PARTS.flatMap((of) => EDITS.map((by) => ({ ...of, ...by })))
  // Only an account gives another id to what an undo brings back.
  const again: EditElsewhere = {
    what: "is made again",
    moves: false,
    change: makeAgain,
  }
  if (name === "in an account") cases.push({ ...PARTS[0]!, ...again })

  it.each(cases)(
    "is not added twice when $part $what elsewhere",
    async ({ day, tile, later, moves, change }) => {
      toast.dismiss()
      const { write, elsewhere } = await openElsewhere(open)
      await elsewhere(() => write(storeContent(BASKETS)))
      await elsewhere(() => cutTwice(write))
      await openDate("2026-10-26", tile)
      await click("Modifier")
      await repeatLine()
      await fill("Notes", "Bring shoes")
      await elsewhere(() => change(write, day))
      expect(await screen.findByRole("alert")).toHaveTextContent(CHANGED)
      const before = shownDates()
      const datesOn = (one: string) =>
        before.filter((date) => date.startsWith(one)).length
      expect([datesOn(day), datesOn(later)]).toEqual(moves ? [0, 1] : [1, 0])
      await questionTakesAnswers()
      await click("Enregistrer")
      await screen.findByText(/^Cet événement a changé entre-temps/)
      expect(shownDates()).toEqual(before)
      expect((await read(write)).events).toHaveLength(storedEvents().length)
      expect(formField("Notes")).toHaveValue("Bring shoes")
    },
  )
})
