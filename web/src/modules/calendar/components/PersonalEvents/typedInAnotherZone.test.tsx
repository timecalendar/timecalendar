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
import { seriesContentOf } from "../../store/seriesEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { fill, formIsClosed } from "../../testing/repeatForm"
import {
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, ON_FRIDAY } from "../../testing/weeklySeries"

// A browser in Tokyo shows the Friday evenings of Paris on Saturday at 00:30. The form of
// the 24th is open, and another place changes its date. The day before, at 23:00, is the
// same day in Paris: it is still the one that is saved. The phone tells the same stories in
// `form-and-moved-date.sqlite.test.tsx`.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

/** 17:30 to 19:00 in Paris, in the summer time. */
const eveningOf = (day: string) => ({
  start: `2026-10-${day}T15:30:00.000Z`,
  end: `2026-10-${day}T17:00:00.000Z`,
})
const FRIDAYS = {
  ...BASKET,
  repeat: { ...BASKET.repeat!, from: "2026-10-09", until: "2026-10-30" },
  time: eveningOf("09"),
}
/** 18:30 to 20:00. */
const AN_HOUR_LATER = {
  ...FRIDAYS,
  time: { start: "2026-10-09T16:30:00.000Z", end: "2026-10-09T18:00:00.000Z" },
}
/** The practice of Thursday 22, on Friday evening. */
const OWN = { ...ON_FRIDAY, id: "own", time: eveningOf("23") }

const valueOf = (label: string) =>
  screen.queryByLabelText(label)?.getAttribute("value") ?? ""
const itShows = (start: string, end: string) =>
  waitFor(() =>
    expect([
      `${valueOf("Date de début")} ${valueOf("Heure de début")}`,
      // One date for both when it is the same day.
      `${valueOf("Date de fin") || valueOf("Date de début")} ${valueOf("Heure de fin")}`,
    ]).toEqual([start, end]),
  )

beforeAll(() => void vi.stubEnv("TZ", "Asia/Tokyo"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(() => void toast.dismiss())

describe.each(OTHER_PLACES)("typed in another zone, %s", (_name, open) => {
  const typeTheDayBefore = async () => {
    await fill("Date de début", "2026-10-23")
    await fill("Heure de début", "23:00")
  }
  const typeTheMorning = () => fill("Heure de début", "09:00")

  /** Opens the form of the 24th on a calendar, types in it, and then the dates move. */
  const typeAndMove = async (
    [before, after]: readonly (typeof FRIDAYS | typeof OWN)[][],
    type: () => Promise<void>,
  ) => {
    const { write, elsewhere } = await openElsewhere(open)
    const others = { dateMarks: [], tasks: [] }
    const content = seriesContentOf({ personalEvents: before!, ...others })
    await elsewhere(() => write(storeContent(content)))
    await openDate("2026-10-19", "Samedi 24 octobre")
    await click("Modifier")
    await itShows("2026-10-24 00:30", "2026-10-24 02:00")
    await type()
    await elsewhere(() =>
      write(async (tx) => {
        for (const { id, time, repeat } of after!)
          await tx.set("personalEvents", id, { time, repeat })
      }),
    )
    await questionTakesAnswers()
  }

  const SERIES = [[FRIDAYS], [AN_HOUR_LATER]]
  const DATE = [[BASKET, OWN], [{ ...OWN, time: eveningOf("16") }]]

  it.each([
    [
      /^Cet événement$/,
      ["10-09 18:30", "10-16 18:30", "10-23 16:00", "10-30 18:30"],
    ],
    [
      /^Cet événement et les suivants/,
      ["10-09 18:30", "10-16 18:30", "10-23 16:00", "10-30 16:00"],
    ],
    [
      /^Tous les événements/,
      ["10-09 16:00", "10-16 16:00", "10-23 16:00", "10-30 16:00"],
    ],
  ])("saves the day that was typed: %s", async (answer, inParis) => {
    await typeAndMove(SERIES, typeTheDayBefore)
    await itShows("2026-10-23 23:00", "2026-10-24 00:30")
    await click("Enregistrer")
    await userEvent.click(await screen.findByRole("radio", { name: answer }))
    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    await waitFor(() =>
      expect(shownDates()).toEqual(inParis.map((date) => `${date} Basket`)),
    )
  })

  // 09:00 in Tokyo is 02:00 in Paris, on the day after the evening.
  it.each([
    [
      /^Cet événement$/,
      ["10-09 18:30", "10-16 18:30", "10-24 02:00", "10-30 18:30"],
    ],
    [
      /^Tous les événements/,
      ["10-10 02:00", "10-17 02:00", "10-24 02:00", "10-31 02:00"],
    ],
  ])("saves the hour that was typed: %s", async (answer, inParis) => {
    await typeAndMove(SERIES, typeTheMorning)
    await itShows("2026-10-24 09:00", "2026-10-24 10:30")
    await click("Enregistrer")
    await userEvent.click(await screen.findByRole("radio", { name: answer }))
    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    await waitFor(() =>
      expect(shownDates()).toEqual(inParis.map((date) => `${date} Basket`)),
    )
  })

  // This date had left the others: no question.
  it.each([
    [
      "the day",
      typeTheDayBefore,
      ["2026-10-23 23:00", "2026-10-24 00:30"],
      "10-23 16:00 Basket",
    ],
    [
      "the hour",
      typeTheMorning,
      ["2026-10-17 09:00", "2026-10-17 10:30"],
      "10-17 02:00 Basket",
    ],
  ] as const)(
    "saves %s of a date changed alone",
    async (_what, type, [start, end], inParis) => {
      await typeAndMove(DATE, type)
      await itShows(start, end)
      await click("Enregistrer")
      await formIsClosed()
      await waitFor(() => expect(shownDates()[1]).toBe(inParis))
    },
  )
})
