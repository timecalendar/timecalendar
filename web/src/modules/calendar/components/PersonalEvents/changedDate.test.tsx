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
import { renderWithProviders } from "@/test/render"
import { storeContent } from "../../../sync/testing/seriesContent"
import {
  BASKETS,
  deletion,
  edit,
  linesOf,
  named,
  rename,
  THURSDAYS,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { addTask } from "../../store/taskEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"
import { button, click, dateOn } from "../../testing/seriesScreen"
import { BASKET } from "../../testing/weeklySeries"

// The date of 29 October is open, in its details, its form or the question, when another
// place changes its series. The screen goes on with it, or says why it does not.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."
const NOT_SAVED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."
/** One hour later. */
const LATER = {
  start: "2026-10-15T17:30:00.000Z",
  end: "2026-10-15T19:00:00.000Z",
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

const newField = () => screen.findByRole("textbox", { name: "Nouvelle tâche" })
const titleField = () => screen.findByRole("textbox", { name: "Titre" })
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
/** The dates of this page, with their tasks. */
const shownLines = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))
const texts = () => useWorkspaceStore.getState().tasks.map(({ text }) => text)

describe.each(OTHER_PLACES)("a date that changes, %s", (_name, open) => {
  let write: Write
  let elsewhere: Awaited<ReturnType<typeof openElsewhere>>["elsewhere"]
  beforeEach(async () => {
    toast.dismiss()
    const reported = vi.spyOn(console, "error").mockReturnValue()
    ;({ write, elsewhere } = await openElsewhere(open))
    await elsewhere(() => write(storeContent(BASKETS)))
    renderWithProviders(<SeriesPage day="2026-10-26" />)
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await screen.findByRole("dialog")
    return () => reported.mockRestore()
  })
  /** The same dates, and the one of the 29th has another event. */
  const cut = () => elsewhere(() => edit(write, "10-22", rename, "following"))
  /** The first task gives the date an event of its own. */
  const addBall = () =>
    elsewhere(() => write(addTask(dateOn("2026-10-29"), "Ball")))
  const isFormClosed = () =>
    waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "Titre" })).toBeNull(),
    )

  it("has other hours: its details follow, and say nothing", async () => {
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { time: LATER })),
    )
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent("19:30"),
    )
    expect(screen.queryByText(CHANGED)).toBeNull()
  })

  it("is in another part: its details close and say so", async () => {
    await cut()
    await isClosed()
    expect(await screen.findAllByText(CHANGED)).toHaveLength(1)
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  it("is really gone: its details close without a word", async () => {
    await elsewhere(() => edit(write, "10-29", deletion, "this"))
    await isClosed()
    expect(screen.queryByText(CHANGED)).toBeNull()
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
  })

  it("has a text that waits: one message, one time, and the text is kept", async () => {
    await click("Ajouter une tâche")
    await userEvent.type(await newField(), "Chaussures")
    await cut()
    await isClosed()
    expect(await screen.findAllByText(NOT_SAVED)).toHaveLength(1)
    expect(screen.queryByText(CHANGED)).toBeNull()

    toast.dismiss()
    await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull())
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    expect(await newField()).toHaveValue("Chaussures")
    await click("sheet.close")
    await isClosed()
    expect(screen.queryByText(NOT_SAVED)).toBeNull()
    expect(texts()).toEqual([])

    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await userEvent.type(await newField(), "{Enter}")
    await waitFor(() => expect(texts()).toEqual(["Chaussures"]))
    await waitFor(() =>
      expect(shownLines()).toContain("10-29 Handball Chaussures"),
    )
  })

  it("closes under its form, which stays with what was typed", async () => {
    await click("Modifier")
    await userEvent.type(await titleField(), " de rue")
    await cut()
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1))
    expect(await titleField()).toHaveValue("Basket de rue")
    expect(screen.queryByText(CHANGED)).toBeNull()
  })

  it("has a task and an event of its own: its form saves there", async () => {
    await click("Modifier")
    await userEvent.type(await titleField(), " de rue")
    await addBall()
    await click("Enregistrer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await userEvent.keyboard("{Enter}")
    await isFormClosed()
    await waitFor(() =>
      expect(shownLines()).toEqual([
        ...named(THURSDAYS.slice(0, 2)),
        "10-29 Basket de rue Ball",
        ...named(THURSDAYS.slice(3)),
      ]),
    )
  })

  it("has a task and an event of its own: the question deletes that one", async () => {
    await click("Supprimer")
    await screen.findByRole("radio", { name: "Cet événement" })
    await addBall()
    // The question says how many tasks go: it is asked again.
    await click("Supprimer")
    await screen.findByText(
      "Ces événements ont changé entre-temps. Vérifiez votre choix.",
    )
    const confirm = await button("Supprimer")
    await waitFor(() =>
      expect(confirm).toHaveAttribute("aria-disabled", "false"),
    )
    await userEvent.click(confirm)
    await isClosed()
    await waitFor(() =>
      expect(shownLines()).toEqual(
        named(THURSDAYS.filter((day) => day !== "10-29")),
      ),
    )
  })
})

it.each(OTHER_PLACES)(
  "a date that is alone left, %s: its details close and say so",
  async (_name, open) => {
    toast.dismiss()
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write(storeContent(BASKETS)))
    renderWithProviders(<SeriesPage day="2026-10-12" />)
    await userEvent.click(tileOn("Jeudi 15 octobre"))
    await screen.findByRole("dialog")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", BASKET.id, { repeat: null })),
    )
    await isClosed()
    expect(await screen.findAllByText(CHANGED)).toHaveLength(1)
    expect(tileOn("Jeudi 15 octobre")).toBeInTheDocument()
  },
)
