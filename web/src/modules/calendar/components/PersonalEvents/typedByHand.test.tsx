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
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { field, fill, formIsClosed } from "../../testing/repeatForm"
import {
  click,
  openDate,
  questionTakesAnswers,
} from "../../testing/seriesScreen"
import { BASKET, ON_FRIDAY } from "../../testing/weeklySeries"

// The form of Friday 23 October is open, from 23:30 to 01:00, and another place moves that
// date, once or there and back. What was typed by hand stays, also when the date has the
// same for a while. The rest follows the date.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const ONLY_THIS_DATE = "Vos changements ne concerneront que cet événement."
const NIGHT = "night"
/** In the summer time of Paris, until the night of 24 October. */
const nightOf = (day: number, start = "21:30", end = "23:00") => ({
  start: `2026-10-${day}T${start}:00.000Z`,
  end: `2026-10-${day}T${end}:00.000Z`,
})
const CONTENT = seriesContentOf({
  personalEvents: [BASKET, { ...ON_FRIDAY, id: NIGHT, time: nightOf(23) }],
  dateMarks: [],
  tasks: [],
})
const LABELS = [
  "Date de début",
  "Heure de début",
  "Date de fin",
  "Heure de fin",
]

const storedNight = () => {
  const { personalEvents } = useWorkspaceStore.getState()
  const { title, time } = personalEvents.find(({ id }) => id === NIGHT)!
  return { title, ...time }
}
const itShows = (texts: string) =>
  waitFor(() =>
    expect(
      LABELS.map((label) => field(label).getAttribute("value")).join(" "),
    ).toBe(texts),
  )
/** Asks nothing: this date had left the others. */
const saves = async () => {
  await click("Enregistrer")
  await formIsClosed()
}
beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("what was typed by hand, %s", (_name, open) => {
  let moveTo: (time: ReturnType<typeof nightOf>) => Promise<void>
  beforeEach(async () => {
    toast.dismiss()
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write(storeContent(CONTENT)))
    moveTo = async (time) => {
      await elsewhere(() =>
        write((tx) => tx.set("personalEvents", NIGHT, { time })),
      )
    }
    await openDate("2026-10-19", "Vendredi 23 octobre")
    await click("Modifier")
    await itShows("2026-10-23 23:30 2026-10-24 01:00")
  })

  it("is half of the end: its date follows, and the rest is typed on", async () => {
    await userEvent.clear(field("Heure de fin"))
    await moveTo(nightOf(16))
    await itShows("2026-10-16 23:30 2026-10-17 ")
    expect(field("Heure de fin")).toHaveFocus()
    await userEvent.type(field("Heure de fin"), "02:00")
    await itShows("2026-10-16 23:30 2026-10-17 02:00")
    await saves()
    await waitFor(() =>
      expect(storedNight()).toEqual({
        title: "Basket",
        start: "2026-10-16T21:30:00.000Z",
        end: "2026-10-17T00:00:00.000Z",
      }),
    )
  })

  it("is half of the start: its day follows", async () => {
    await userEvent.clear(field("Heure de début"))
    await moveTo(nightOf(16))
    await itShows("2026-10-16  2026-10-17 01:00")
    await userEvent.type(field("Heure de début"), "23:00")
    await itShows("2026-10-16 23:00 2026-10-17 00:30")
  })

  it("is the date of the end: it stays, and the start follows", async () => {
    await fill("Date de fin", "2026-10-25")
    await moveTo(nightOf(22))
    await itShows("2026-10-22 23:30 2026-10-25 01:00")
    await moveTo(nightOf(23))
    await itShows("2026-10-23 23:30 2026-10-25 01:00")
    // Typed back, it is the one of the date again.
    await fill("Date de fin", "2026-10-24")
    await moveTo(nightOf(16))
    await itShows("2026-10-16 23:30 2026-10-17 01:00")
  })

  it("is a day: it stays when the date comes to it and leaves", async () => {
    await fill("Titre", "Match")
    await fill("Date de début", "2026-10-24")
    await moveTo(nightOf(24))
    await moveTo(nightOf(23))
    await questionTakesAnswers()
    await itShows("2026-10-24 23:30 2026-10-25 01:00")
    await saves()
    await waitFor(() =>
      expect(storedNight()).toEqual({ title: "Match", ...nightOf(24) }),
    )
  })

  it("is a day: it stays when the date leaves it under the question", async () => {
    await fill("Titre", "Match")
    await fill("Date de début", "2026-10-22")
    await moveTo(nightOf(22))
    await click("Enregistrer")
    await userEvent.click(
      await screen.findByRole("radio", { name: "Cet événement" }),
    )
    await moveTo(nightOf(23))
    await questionTakesAnswers()
    await click("Enregistrer")
    // On another day than its date, it is for this date only: the form says so.
    await screen.findByText(ONLY_THIS_DATE)
    await itShows("2026-10-22 23:30 2026-10-23 01:00")
    expect(storedNight()).toEqual({ title: "Basket", ...nightOf(23) })
    await questionTakesAnswers()
    await saves()
    await waitFor(() =>
      expect(storedNight()).toEqual({ title: "Match", ...nightOf(22) }),
    )
  })

  it("is the day of the date again: the form follows", async () => {
    await fill("Date de début", "2026-10-24")
    await fill("Date de début", "2026-10-23")
    await moveTo(nightOf(16))
    await itShows("2026-10-16 23:30 2026-10-17 01:00")
  })

  it("is the first day, once the date is on another one: it stays", async () => {
    await moveTo(nightOf(16))
    await itShows("2026-10-16 23:30 2026-10-17 01:00")
    await fill("Date de début", "2026-10-23")
    await moveTo(nightOf(23))
    await moveTo(nightOf(15))
    await questionTakesAnswers()
    await itShows("2026-10-23 23:30 2026-10-24 01:00")
  })

  it("is an hour: it stays when the date comes to it and leaves", async () => {
    await fill("Heure de début", "23:00")
    await moveTo(nightOf(23, "21:00", "22:30"))
    await moveTo(nightOf(23))
    await itShows("2026-10-23 23:00 2026-10-24 00:30")
    await saves()
    await waitFor(() =>
      expect(storedNight()).toEqual({
        title: "Basket",
        ...nightOf(23, "21:00", "22:30"),
      }),
    )
  })

  it("is an end: it stays when the date comes to it and leaves", async () => {
    await fill("Heure de fin", "00:30")
    await moveTo(nightOf(23, "21:30", "22:30"))
    await moveTo(nightOf(23))
    await itShows("2026-10-23 23:30 2026-10-24 00:30")
    await saves()
    await waitFor(() =>
      expect(storedNight()).toEqual({
        title: "Basket",
        ...nightOf(23, "21:30", "22:30"),
      }),
    )
  })

  it("is what the date has now: the form closes without a question", async () => {
    await fill("Date de début", "2026-10-22")
    await moveTo(nightOf(22))
    await click("Annuler")
    await formIsClosed()
  })

  it("is not what the date has any more: closing asks first", async () => {
    await fill("Date de début", "2026-10-22")
    await moveTo(nightOf(22))
    await moveTo(nightOf(23))
    await click("Annuler")
    await screen.findByText("Abandonner les modifications ?")
  })
})
