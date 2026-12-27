import "fake-indexeddb/auto"
import { configure, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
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
  addSecondPart,
  BASKETS,
  cutTwice,
  deletion,
  edit,
  rename,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import {
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"
import { click, openDate, shownDates } from "../../testing/seriesScreen"

// Two devices each cut the series on 29 October: the date is Handball on Thursday 29, and
// Swimming on Wednesday 28.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
// Each example draws the whole form, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(() => {
  // What cannot be saved is reported.
  const reported = vi.spyOn(console, "error").mockReturnValue()
  return () => reported.mockRestore()
})

const field = () => screen.getByRole("textbox", { name: "Nouvelle tâche" })
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
const isTold = () =>
  waitFor(() => expect(useWorkspaceStore.getState().failure).not.toBeNull())

describe.each(OTHER_PLACES)("the open details of a date, %s", (_name, open) => {
  it.each(["this", "all"] as const)(
    "close when it is deleted elsewhere (%s), and its text is not saved on the other one",
    async (answer) => {
      const { write, elsewhere } = await openElsewhere(open)
      await elsewhere(() => write(storeContent(BASKETS)))
      await elsewhere(() => cutTwice(write))
      renderWithProviders(<SeriesPage day="2026-10-26" />)
      await userEvent.click(tileOn("Jeudi 29 octobre"))
      await userEvent.click(
        await screen.findByRole("button", { name: "Ajouter une tâche" }),
      )
      await userEvent.type(field(), "Handball shoes")
      await elsewhere(() => edit(write, "10-29", deletion, answer))
      await isClosed()
      await isTold()
      useWorkspaceStore.setState({ failure: null })

      // Each part is a series of its own since: the text is of the one that is gone.
      await userEvent.click(tileOn("Mercredi 28 octobre"))
      expect(await screen.findByRole("dialog")).toHaveTextContent("Swimming")
      expect(screen.queryByDisplayValue("Handball shoes")).toBeNull()
      await userEvent.click(screen.getByRole("button", { name: "sheet.close" }))
      await isClosed()
      expect(useWorkspaceStore.getState()).toMatchObject({
        tasks: [],
        failure: null,
      })
    },
  )
})

/** The date of 5 November is Gala, changed alone. Both parts give its name. */
const gala: Parameters<typeof edit>[2] = (opened) => ({
  do: "change",
  form: { opened, saved: { ...opened, title: "Gala" }, zone: "Europe/Paris" },
})

describe.each(OTHER_PLACES)("a changed date of both, %s", (_name, open) => {
  const openForm = async () => {
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write(storeContent(BASKETS)))
    await elsewhere(async () => {
      await edit(write, "10-29", rename, "following")
      await edit(write, "11-05", gala, "this")
      await addSecondPart(write)
    })
    const before = shownDates()
    expect(before.filter((date) => date.startsWith("11-0"))).toEqual([
      "11-05 18:30 Gala",
    ])
    await openDate("2026-11-02", "Jeudi 5 novembre")
    await click("Modifier")
    expect(await repeatLine()).toHaveTextContent("Jamais")
    return before
  }

  it("is changed as an event that shows once, without a question", async () => {
    const before = await openForm()
    await fill("Titre", "Match")
    await click("Enregistrer")
    await formIsClosed()
    expect(await screen.findByText("Événement modifié")).toBeInTheDocument()
    expect(shownDates()).toEqual(
      before.map((date) => date.replace("Gala", "Match")),
    )
  })

  it("gets a rule: a series of its own, and the parts stay as they are", async () => {
    const before = await openForm()
    const parts = storedEvents().filter(({ repeat }) => repeat)
    await pickRepeat(/^Toutes les semaines/)
    await click("Enregistrer")
    await formIsClosed()
    const isGala = (date: string) => date.endsWith("Gala")
    expect(shownDates().filter((date) => !isGala(date))).toEqual(
      before.filter((date) => !isGala(date)),
    )
    expect(shownDates().filter(isGala).slice(0, 3)).toEqual([
      "11-05 18:30 Gala",
      "11-12 18:30 Gala",
      "11-19 18:30 Gala",
    ])
    const series = storedEvents().filter(({ repeat }) => repeat)
    expect(series).toEqual(expect.arrayContaining(parts))
    expect(series).toHaveLength(parts.length + 1)
    expect(series.find(({ title }) => title === "Gala")).toMatchObject({
      partOf: null,
    })
  })
})
