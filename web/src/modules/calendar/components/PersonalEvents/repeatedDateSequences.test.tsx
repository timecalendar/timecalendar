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
import {
  button,
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, hideDate, storeSeries } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// The date of the form and its series go away and come back in another tab, one after the
// other. Once it was gone, the form never saves on an event that exists. The practice is on every Thursday from 15 October to 17 December 2026, ten times,
// and the form is the one of the 29th. What happened to it counts, and not only what is
// left: see `repeatedDateGone.test.tsx` for one step at a time.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const ALONE = /^Cet événement n’existe plus, mais d’autres dates sont toujours/
const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."
const NOT_SAVED = /^Cet événement a changé entre-temps\./
const GONE = /^Cet événement n’existe plus\. Enregistrez-le/

let otherTab: WorkspaceBackend
const write: Write = (work) => writeWorkspace(otherTab, work)
type Undo = Awaited<ReturnType<typeof editSeries>>

/** Also under a question, which hides the form. */
const says = (text: RegExp | string) =>
  waitFor(() => expect(screen.getByText(text)).toBeInTheDocument())

const loseDate = async () => {
  const undo = await act(() => editSeries(write, "10-29", deletion, "this"))
  await says(ALONE)
  return undo
}
const loseSeries = async () => {
  const undo = await act(() => editSeries(write, "10-15", deletion, "all"))
  await says(GONE)
  expect(shownDates()).toEqual([])
  return undo
}
const giveBack = async (undo: Undo) => {
  await act(() => write(undo))
}
/** Another device took the deletion of the date back before it heard of the series. */
const giveDateBack = async () => {
  await act(() =>
    write(async (tx) => {
      for (const { id } of await tx.all("dateMarks"))
        await tx.remove("dateMarks", id)
    }),
  )
}

/** In one write, and under the id that it had: the undo of a deletion gives a new one. */
const giveSeriesWithoutTheDate = () =>
  act(() =>
    storeSeries(otherTab, { rows: [BASKET], marks: [hideDate("2026-10-29")] }),
  )
const giveSameSeries = () =>
  act(() => storeSeries(otherTab, { rows: [BASKET] }))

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

const showsNewEvent = async () => {
  expect(await repeatLine()).toHaveTextContent("Jamais")
  expect(screen.queryByLabelText("Nombre de fois")).toBeNull()
  expect(screen.queryByLabelText("Jusqu’au")).toBeNull()
}
const showsPicked = async () => {
  expect(await repeatLine()).toHaveTextContent("Tous les jours")
  expect(field("Nombre de fois")).toHaveValue("4")
}

type Sequence = {
  run: () => Promise<unknown>
  shows: () => Promise<void>
  /** How many dates there are once the form is saved. */
  saved?: number
  /** The date shows again: added, it would be there twice. */
  isChanged?: boolean
}
const SEQUENCES: Record<string, Sequence> = {
  "the date, then its series": {
    run: async () => {
      await loseDate()
      await loseSeries()
    },
    shows: showsNewEvent,
    saved: 1,
  },
  "the date and its series together": {
    run: loseSeries,
    shows: showsPicked,
    saved: 4,
  },
  "the date, which comes back": {
    run: async () => {
      await giveBack(await loseDate())
      await says(CHANGED)
    },
    shows: showsNewEvent,
    isChanged: true,
  },
  "the date, which comes back, then its series": {
    run: async () => {
      await giveBack(await loseDate())
      await says(CHANGED)
      await loseSeries()
    },
    shows: showsNewEvent,
    saved: 1,
  },
  "the date, then its series, which comes back without it": {
    run: async () => {
      await loseDate()
      await giveBack(await loseSeries())
      await waitFor(() => expect(shownDates()).toHaveLength(9))
    },
    shows: showsNewEvent,
    saved: 10,
  },
  "the date, then its series, then all comes back": {
    run: async () => {
      await loseDate()
      await giveBack(await loseSeries())
      await giveDateBack()
      await says(CHANGED)
    },
    shows: showsNewEvent,
    isChanged: true,
  },
  "the two together, and an undo makes them again": {
    run: async () => {
      await giveBack(await loseSeries())
      await says(CHANGED)
    },
    shows: showsPicked,
    isChanged: true,
  },
  "the two together, which come back as they were": {
    run: async () => {
      await loseSeries()
      await giveSameSeries()
      await says(CHANGED)
    },
    shows: showsPicked,
    isChanged: true,
  },
  "the two together, and the series comes back without it": {
    run: async () => {
      await loseSeries()
      await giveSeriesWithoutTheDate()
      await says(ALONE)
    },
    shows: showsNewEvent,
    saved: 10,
  },
}
const sequences = Object.entries(SEQUENCES)

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  await act(() => storeSeries(otherTab, { rows: [BASKET] }))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await repeatLine()
  return () => vi.useRealTimers()
})

describe.each(sequences)("goes away: %s", (_, sequence) => {
  const { run, shows, saved, isChanged } = sequence
  const pickFourDays = async () => {
    await pickRepeat(/^Tous les jours/)
    await typeTimes("4")
  }
  const savesWhatItShows = async () => {
    await shows()
    if (isChanged) {
      const before = storedEvents()
      toast.dismiss()
      await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull())
      await click("Enregistrer")
      await screen.findByText(NOT_SAVED)
      expect(storedEvents()).toEqual(before)
      await shows()
      return
    }
    await saveIt()
    expect(shownDates()).toHaveLength(saved!)
    expect(shownDates()).toContain("10-29 18:30 Basket")
  }

  it("the form shows and saves the right repetition", async () => {
    await pickFourDays()
    await run()
    await savesWhatItShows()
  })

  it.each([
    ["Modifier « Basket » ?", pickFourDays],
    ["Supprimer les dates suivantes ?", () => pickRepeat(/^Jamais/)],
  ])("the question that waited is over: %s", async (question, pick) => {
    await pick()
    await click("Enregistrer")
    await screen.findByText(question)
    await questionTakesAnswers()
    await run()
    const before = shownDates()
    await userEvent.keyboard("{Enter}")
    await screen.findByText(NOT_SAVED)
    expect(screen.queryByText(question)).toBeNull()
    expect(await button("Enregistrer")).toHaveFocus()
    expect(shownDates()).toEqual(before)
    await questionTakesAnswers()
    if (shows !== showsPicked) await savesWhatItShows()
    else if (question.startsWith("Modifier")) await savesWhatItShows()
    else expect(await repeatLine()).toHaveTextContent("Jamais")
  })
})

describe("a new event, once the date is gone and then its series", () => {
  it("keeps what is picked in between, without the end of before", async () => {
    await typeTimes("4")
    await loseDate()
    await pickRepeat(/^Tous les jours/)
    await loseSeries()
    expect(await repeatLine()).toHaveTextContent("Tous les jours")
    expect(await button("Jamais")).toHaveAttribute("aria-pressed", "true")
    await saveIt()
    expect(storedEvents()).toMatchObject([
      { repeat: { unit: "day", from: "2026-10-29", until: null } },
    ])
  })

  it("asks before it loses the rule of before, picked again", async () => {
    await loseDate()
    await pickRepeat(/^Toutes les semaines/)
    await loseSeries()
    await escape()
    expect(
      await screen.findByText("Abandonner les modifications ?"),
    ).toBeVisible()
  })

  it("closes without a word when nothing was picked", async () => {
    await fill("Titre", "Basket")
    await loseDate()
    await loseSeries()
    await escape()
    await formIsClosed()
  })
})
