import "fake-indexeddb/auto"
import { configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { SeriesContent } from "@timecalendar/client-core/events"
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
  linesOf,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import type { WorkspaceWork } from "../../store/workspaceWriter"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { SeriesPage, tileOn } from "../../testing/SeriesPage"
import { click } from "../../testing/seriesScreen"

// Nothing is asked before an event that shows once is deleted. So the tasks on screen at
// the press go with it, those that were just typed too, and no other one.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const [BASKET] = BASKETS.events
const ONCE: SeriesContent = {
  ...BASKETS,
  events: [{ ...BASKET!, repeat: null }],
}
const ONLY_DATE: SeriesContent = {
  ...BASKETS,
  events: [{ ...BASKET!, repeat: { ...BASKET!.repeat!, until: "2026-10-15" } }],
}
const CHANGED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."

/** On the event itself: a task on a date of a series would make another event of it. */
const addBall: WorkspaceWork<void> = (tx) =>
  tx.add("tasks", {
    id: "ball",
    owner: BASKET!.id,
    text: "Ball",
    done: false,
    position: "V",
  })

const lines = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))
const undo = async () => {
  const notice = (await screen.findByText("Événement supprimé")).closest("li")!
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("a deletion, %s", (_name, open) => {
  let write: Write
  type Page = Awaited<ReturnType<typeof openElsewhere>>
  let page: Page
  beforeEach(async () => {
    toast.dismiss()
    const reported = vi.spyOn(console, "error").mockReturnValue()
    page = await openElsewhere(open)
    write = page.write
    return () => reported.mockRestore()
  })
  const show = async (content: SeriesContent) => {
    await page.elsewhere(() => write(storeContent(content)))
    renderWithProviders(<SeriesPage day="2026-10-12" />)
    await userEvent.click(tileOn("Jeudi 15 octobre"))
  }

  describe.each([
    ["of an event that shows once", ONCE],
    ["of the only date of a series", ONLY_DATE],
  ])("%s", (_of, content) => {
    it("takes no task that came after the press", async () => {
      await show(content)
      page.cutIn(() => write(addBall))
      await click("Supprimer")
      await screen.findByText(CHANGED)
      await page.settle()
      expect(lines()).toEqual(["10-15 Basket Ball"])

      // The task is on screen now.
      await within(screen.getByRole("dialog")).findByText("Ball")
      await click("Supprimer")
      await waitFor(() => expect(lines()).toEqual([]))
      await undo()
      await waitFor(() => expect(lines()).toEqual(["10-15 Basket Ball"]))
    })

    it("takes the tasks that this page was still saving", async () => {
      await show(content)
      await click("Ajouter une tâche")
      const goOn = page.slowDown()
      const field = await screen.findByRole("textbox", {
        name: "Nouvelle tâche",
      })
      await userEvent.type(field, "Shoes{Enter}")
      await userEvent.type(field, "Water")
      await click("Supprimer")
      await goOn()
      await waitFor(() => expect(lines()).toEqual([]))
      expect(screen.queryByText(CHANGED)).toBeNull()
      await undo()
      await waitFor(() => expect(lines()).toHaveLength(1))
      expect(lines()[0]).toMatch(/^10-15 Basket (?=.*Shoes)(?=.*Water)/u)
    })
  })

  it("takes a task that another place removed while its text was changed", async () => {
    await show(ONCE)
    await page.elsewhere(() => write(addBall))
    await click("Modifier : Ball")
    const field = await screen.findByRole("textbox", { name: "Tâche" })
    await userEvent.type(field, " and shoes")
    page.cutIn(() => write((tx) => tx.remove("tasks", "ball")))
    await click("Supprimer")
    await waitFor(() => expect(lines()).toEqual([]))
    expect(screen.queryByText(CHANGED)).toBeNull()
  })
})
