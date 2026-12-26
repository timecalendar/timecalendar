import "fake-indexeddb/auto"
import {
  act,
  configure,
  createEvent,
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
} from "../../testing/repeatForm"
import {
  button,
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, storeSeries } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// What gives the focus back to "Enregistrer" can come from a key that is still down, or
// that is pressed twice: that one was for the page before.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
/** How long an event can be missing, longer than the real time where a slow run would miss it. */
const missing = vi.hoisted(() => ({ time: 500 }))
vi.mock("../../business/useEventSelection", async (original) => ({
  ...(await original<object>()),
  get GONE_AFTER_MS() {
    return missing.time
  },
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const NOT_SAVED = /^Cet événement a changé entre-temps\./
const QUESTION = "Modifier « Basket » ?"

let otherTab: WorkspaceBackend
const write: Write = (work) => writeWorkspace(otherTab, work)
const deleteAll = () => act(() => editSeries(write, "10-15", deletion, "all"))
const saveButton = () => button("Enregistrer")

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  toast.dismiss()
  missing.time = 500
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  otherTab = await openTestWorkspace()
  await act(() => storeSeries(otherTab, { rows: [BASKET] }))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await fill("Titre", "Match")
  await pickRepeat(/^Tous les jours/)
  return () => vi.useRealTimers()
})

const ask = async () => {
  await click("Enregistrer")
  await screen.findByText(QUESTION)
  await questionTakesAnswers()
}

const WAYS: [string, () => Promise<unknown>][] = [
  [
    "a question that is over",
    async () => {
      await ask()
      await deleteAll()
      await waitFor(() =>
        expect(screen.getByText(/n’existe plus/)).toBeInTheDocument(),
      )
      await userEvent.keyboard("{Enter}")
      await screen.findByText(NOT_SAVED)
    },
  ],
  [
    "Annuler under a question",
    async () => {
      await ask()
      await deleteAll()
      await waitFor(() =>
        expect(screen.getByText(/n’existe plus/)).toBeInTheDocument(),
      )
      await click("Annuler")
    },
  ],
  [
    "Continuer la modification",
    async () => {
      await deleteAll()
      await screen.findByText(/n’existe plus/)
      ;(await saveButton()).focus()
      await userEvent.keyboard("{Escape}")
      await click("Continuer la modification")
    },
  ],
  [
    "a refusal without a question",
    async () => {
      // The screen has not said yet that the event is gone.
      missing.time = 3000
      await deleteAll()
      const save = await saveButton()
      save.focus()
      fireEvent.click(save)
      await screen.findByText(NOT_SAVED)
      await screen.findByText(/n’existe plus/)
    },
  ],
]

describe.each(WAYS)("after %s", (_, back) => {
  it("a second press saves nothing, and a later one does", async () => {
    // However slow this run is, the second press is right after the first one.
    const clock = vi
      .spyOn(performance, "now")
      .mockReturnValue(performance.now())
    await back()
    expect(shownDates()).toEqual([])
    fireEvent.click(await saveButton())
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    expect(shownDates()).toEqual([])

    clock.mockRestore()
    await questionTakesAnswers()
    fireEvent.click(await saveButton())
    await formIsClosed()
    expect(shownDates()).toContain("10-29 18:30 Match")
  })
})

it("a second click on the answer, while the sheet closes, says nothing", async () => {
  await ask()
  const confirm = (await saveButton()) as HTMLButtonElement
  fireEvent.click(confirm)
  await waitFor(() => expect(shownDates()).toContain("10-29 18:30 Match"))
  const before = shownDates()
  await screen.findByText(/^Événements? modifiés?$/)
  expect(confirm).toBeInTheDocument()
  fireEvent.click(confirm)
  await formIsClosed()
  await questionTakesAnswers()
  expect(screen.queryByText(NOT_SAVED)).toBeNull()
  expect(shownDates()).toEqual(before)
})

describe("a key that is held down", () => {
  const held = { key: "Enter", repeat: true }
  /** The browser presses the button, or saves the form, for a key that nobody refuses. */
  const isRefused = (on: HTMLElement) => {
    const event = createEvent.keyDown(on, held)
    fireEvent(on, event)
    return event.defaultPrevented
  }

  it("is refused by Enregistrer, however long", async () => {
    const save = await saveButton()
    await questionTakesAnswers()
    expect(isRefused(save)).toBe(true)
    fireEvent.keyDown(save, { key: "Enter" })
    fireEvent.click(save)
    await screen.findByText(QUESTION)
  })

  it("is refused by the fields that save the form", () => {
    expect(isRefused(field("Titre"))).toBe(true)
    expect(isRefused(field("Lieu"))).toBe(true)
  })

  it("still writes empty lines in the notes, and opens the list", async () => {
    expect(isRefused(field("Notes"))).toBe(false)
    const first = createEvent.keyDown(await repeatLine(), { key: "Enter" })
    fireEvent(await repeatLine(), first)
    expect(await screen.findByRole("listbox")).toBeVisible()
  })
})
