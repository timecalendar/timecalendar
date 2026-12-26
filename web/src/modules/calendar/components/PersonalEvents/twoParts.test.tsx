import "fake-indexeddb/auto"
import { screen, waitFor } from "@testing-library/react"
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
  BASKETS,
  cutTwice,
  deletion,
  edit,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"

// Two devices each cut the series on 29 October: the date is Handball on Thursday 29, and
// Swimming on Wednesday 28.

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

      // The text is still shown by the name of the date.
      await userEvent.click(tileOn("Mercredi 28 octobre"))
      expect(await screen.findByRole("dialog")).toHaveTextContent("Swimming")
      expect(field()).toHaveValue("Handball shoes")
      await userEvent.click(screen.getByRole("button", { name: "sheet.close" }))
      await isClosed()
      // The student knows that it waits: once is enough.
      expect(useWorkspaceStore.getState()).toMatchObject({
        tasks: [],
        failure: null,
      })
    },
  )
})
