import "fake-indexeddb/auto"
import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react"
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
import type { PersonalEventRow } from "../../store/workspaceRows"
import { seriesContentOf } from "../../store/seriesEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import {
  field,
  fill,
  formIsClosed,
  pickRepeat,
  storedEvents,
} from "../../testing/repeatForm"
import {
  button,
  click,
  openDate,
  questionTakesAnswers,
} from "../../testing/seriesScreen"
import { BASKET, DENTIST, ON_FRIDAY } from "../../testing/weeklySeries"
import { toDateTimeText } from "./dateTimeText"

// The form of an event is open, and another place edits that event. What nobody typed is
// what the event has now, what was typed stays, and nothing changes in a field where the
// student is.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const OPEN = "open"
const EVENTS = [
  ["a date of a series", ON_FRIDAY, "2026-10-19", "Vendredi 23 octobre"],
  ["an event that shows once", DENTIST, "2026-10-26", "Mardi 27 octobre"],
] as const
const PLACES = OTHER_PLACES.flatMap(([place, open]) =>
  EVENTS.map(([name, ...event]) => [`${name}, ${place}`, open, event] as const),
)

const stored = () => {
  const { title, color, location, description, time } = storedEvents().find(
    ({ id }) => id === OPEN,
  )!
  return { title, color, location, description, ...time }
}
/** An hour of the other place, in Paris. */
const hourOf = (instant: string) =>
  new Date(instant).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  })
const itShows = (label: string, value: string) =>
  waitFor(() => expect(field(label)).toHaveValue(value))
/** The title has the focus when the form opens, and no field has it after. */
const leaveTitle = async () => {
  const cancel = await button("Annuler")
  act(() => cancel.focus())
}
/** Asks nothing: the hours are typed, or the event shows once. */
const saves = async () => {
  await questionTakesAnswers()
  await click("Enregistrer")
  await formIsClosed()
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(PLACES)(
  "the open form of %s",
  (_name, open, [row, day, tile]) => {
    const date = row.time.start.slice(0, 10)
    const time = {
      start: `${date}T10:00:00.000Z`,
      end: `${date}T10:45:00.000Z`,
    }
    let change: (fields: Partial<PersonalEventRow>) => Promise<void>
    beforeEach(async () => {
      toast.dismiss()
      const { write, elsewhere } = await openElsewhere(open)
      const content = seriesContentOf({
        personalEvents: [BASKET, { ...row, id: OPEN }],
        dateMarks: [],
        tasks: [],
      })
      await elsewhere(() => write(storeContent(content)))
      change = async (fields) => {
        await elsewhere(() =>
          write((tx) => tx.set("personalEvents", OPEN, fields)),
        )
      }
      await openDate(day, tile)
      await click("Modifier")
      await itShows("Titre", row.title)
    })

    it("shows the texts and the hours of now, and saves only what was typed", async () => {
      await leaveTitle()
      await change({
        title: "Tournoi",
        color: "#9C27B0",
        location: "Stade",
        description: "Venir en avance",
        time,
      })
      await itShows("Titre", "Tournoi")
      await itShows("Lieu", "Stade")
      await itShows("Notes", "Venir en avance")
      await itShows("Heure de fin", hourOf(time.end))
      await itShows("Heure de début", hourOf(time.start))
      expect(screen.getByRole("radio", { name: "Violet" })).toBeChecked()
      await fill("Lieu", "Piscine")
      await questionTakesAnswers()
      await click("Enregistrer")
      if (row.partOf) {
        await screen.findByRole("radio", { name: "Cet événement" })
        await questionTakesAnswers()
        await userEvent.keyboard("{Enter}")
      }
      await formIsClosed()
      await waitFor(() =>
        expect(stored()).toMatchObject({
          title: "Tournoi",
          color: "#9C27B0",
          location: "Piscine",
          description: "Venir en avance",
          ...time,
        }),
      )
    })

    it("closes without a question when nothing was typed", async () => {
      await leaveTitle()
      await change({ title: "Tournoi", time })
      await itShows("Titre", "Tournoi")
      await click("Annuler")
      await formIsClosed()
    })

    it("keeps what was typed, also when the event gets the same for a while", async () => {
      await fill("Titre", "Match")
      await fill("Heure de fin", "23:00")
      await change({ title: "Match", location: "Stade" })
      await itShows("Lieu", "Stade")
      await change({ title: "Tournoi", time })
      await itShows("Heure de début", hourOf(time.start))
      expect(field("Titre")).toHaveValue("Match")
      expect(field("Heure de fin")).toHaveValue("23:00")
      await saves()
      await waitFor(() =>
        expect(stored()).toMatchObject({
          title: "Match",
          location: "Stade",
          start: time.start,
        }),
      )
      expect(new Date(stored().end).getHours()).toBe(23)
    })

    it("saves a title that the event had for a while, before the question", async () => {
      await fill("Titre", "Match")
      await fill("Lieu", "Piscine")
      await change({ title: "Match", description: "Venir en avance" })
      await itShows("Notes", "Venir en avance")
      await questionTakesAnswers()
      await click("Enregistrer")
      if (row.partOf) {
        await screen.findByRole("radio", { name: "Cet événement" })
        await change({ title: "Tournoi" })
        await questionTakesAnswers()
        await userEvent.keyboard("{Enter}")
      }
      await formIsClosed()
      await waitFor(() =>
        expect(stored()).toMatchObject({
          title: "Match",
          location: "Piscine",
          description: "Venir en avance",
        }),
      )
    })

    it("saves nothing, and asks nothing, when only spaces were typed", async () => {
      await fill("Titre", `${row.title} `)
      await fill("Lieu", `${row.location ?? ""} `)
      await fill("Notes", " ")
      const elsewhere = {
        title: "Tournoi",
        location: "Stade",
        description: "Venir en avance",
      }
      await change({ ...elsewhere, time })
      await itShows("Heure de fin", hourOf(time.end))
      await saves()
      expect(stored()).toMatchObject({ ...elsewhere, ...time })
    })

    it("saves nothing for one more space, once the event has another text", async () => {
      const type = async (label: string) => {
        await userEvent.type(field(label), " ")
        await userEvent.tab()
      }
      await type("Titre")
      await type("Notes")
      const elsewhere = { title: "Tournoi", description: "Venir en avance" }
      await change({ ...elsewhere, location: "Stade" })
      await itShows("Lieu", "Stade")
      await type("Titre")
      await type("Notes")
      await saves()
      expect(stored()).toMatchObject({ ...elsewhere, location: "Stade" })
    })

    it("asks nothing when the event has all that was typed, but for a space", async () => {
      await userEvent.type(field("Titre"), " ")
      await fill("Lieu", "Piscine")
      const elsewhere = { title: "Tournoi", location: "Piscine" }
      await change({ ...elsewhere, description: "Venir en avance" })
      await itShows("Notes", "Venir en avance")
      await saves()
      expect(stored()).toMatchObject(elsewhere)
    })

    it("keeps an end that was typed when the day of the start is typed back", async () => {
      await fill("Heure de fin", "23:00")
      await userEvent.clear(field("Date de début"))
      await leaveTitle()
      await change({ time })
      await itShows("Heure de début", hourOf(time.start))
      await fill("Date de début", toDateTimeText(new Date(time.start)).date)
      expect(field("Heure de fin")).toHaveValue("23:00")
      await saves()
      await waitFor(() => expect(stored().start).toBe(time.start))
      expect(new Date(stored().end).getHours()).toBe(23)
    })

    it("keeps an hour that was typed while the day was missing", async () => {
      await userEvent.clear(field("Date de début"))
      await fill("Heure de début", "13:00")
      await fill("Date de début", toDateTimeText(new Date(time.start)).date)
      await leaveTitle()
      await change({ time })
      await change({ location: "Stade" })
      await itShows("Lieu", "Stade")
      expect(field("Heure de début")).toHaveValue("13:00")
      await click("Annuler")
      await button("Abandonner")
    })

    it("says the title of now over the page of a custom rule", async () => {
      await pickRepeat(/^Personnaliser/)
      await screen.findByText(`${row.title} · `, { exact: false })
      await change({ title: "Tournoi" })
      await screen.findByText("Tournoi · ", { exact: false })
      expect(screen.queryByText(`${row.title} · `, { exact: false })).toBeNull()
    })

    it("follows again once the text is typed back", async () => {
      await fill("Titre", "Match")
      await fill("Titre", row.title)
      await change({ title: "Tournoi" })
      await itShows("Titre", "Tournoi")
    })

    it("does not change a text where the student is", async () => {
      expect(field("Titre")).toHaveFocus()
      await change({ title: "Tournoi", location: "Stade" })
      await itShows("Lieu", "Stade")
      expect(field("Titre")).toHaveValue(row.title)
      await leaveTitle()
      await itShows("Titre", "Tournoi")
    })

    it("does not change the hours while the student is in one of them", async () => {
      const [start, end] = ["Heure de début", "Heure de fin"].map(
        (label) => (field(label) as HTMLInputElement).value,
      )
      await userEvent.click(field("Heure de fin"))
      await change({ location: "Stade", time })
      await itShows("Lieu", "Stade")
      expect(field("Heure de début")).toHaveValue(start)
      expect(field("Heure de fin")).toHaveValue(end)
      await userEvent.click(field("Lieu"))
      await itShows("Heure de début", hourOf(time.start))
      expect(field("Heure de fin")).toHaveValue(hourOf(time.end))
    })

    it("leaves the title of elsewhere when the form is saved from the title", async () => {
      await change({ title: "Tournoi", location: "Stade" })
      await itShows("Lieu", "Stade")
      await questionTakesAnswers()
      // Enter in the title, which keeps the focus.
      fireEvent.submit(field("Titre").closest("form")!)
      await formIsClosed()
      expect(stored().title).toBe("Tournoi")
    })
  },
)
