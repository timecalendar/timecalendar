import "fake-indexeddb/auto"
import { act, configure, screen } from "@testing-library/react"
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
  linesOf,
  named,
  read,
  rename,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { createMemoryBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import {
  field,
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
} from "../../testing/repeatForm"
import {
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, hideDate } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// Another tab changes the event of the open form, and the student answers before the screen
// says so, or once a slow tab wakes up. The form adds an event again only when it says that
// the event is deleted, and when that is true at that moment.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
/** How long an event can be missing. Its timer is as late as this time is long. */
const missing = vi.hoisted(() => ({ time: 500 }))
vi.mock("../../business/useEventSelection", async (original) => ({
  ...(await original<object>()),
  get GONE_AFTER_MS() {
    return missing.time
  },
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."
const NOT_SAVED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."
const NOW = new Date("2026-10-14T08:00:00Z")

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(() => {
  toast.dismiss()
  missing.time = 500
  vi.setSystemTime(NOW)
  return () => vi.useRealTimers()
})

/** A tab whose screen hears of the other one only when it is told to. */
async function openLateTab() {
  const backend = createMemoryBackend()
  const write: Write = (work) => writeWorkspace(backend, work)
  let isLate = false
  let late: (() => void)[] = []
  await openTestWorkspace({
    ...backend,
    watch: (table, send, fail, onRead) =>
      backend.watch(
        table,
        (rows) => {
          if (isLate) late.push(() => send(rows))
          else send(rows)
        },
        fail,
        onRead,
      ),
  })
  return {
    write,
    /** The dates that are stored, also when the screen does not have them. */
    stored: async () => linesOf(await read(write)),
    hearNothing: () => {
      isLate = true
    },
    hear: () => {
      isLate = false
      const waiting = late
      late = []
      act(() => waiting.forEach((send) => send()))
    },
  }
}

const saveIsRefused = async () => {
  await click("Enregistrer")
  await screen.findByText(NOT_SAVED)
}

describe("an answer, before the screen hears of the other tab", () => {
  it("does not add a series again that came back", async () => {
    const { write, stored, hearNothing, hear } = await openLateTab()
    await act(() => write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await repeatLine()
    const undo = await act(() => editSeries(write, "10-15", deletion, "all"))
    await screen.findByText(/^Cet événement n’existe plus\. Enregistrez-le/)
    hearNothing()
    await write(undo)
    await editSeries(write, "10-29", deletion, "this")
    expect(shownDates()).toEqual([])
    expect(await repeatLine()).toHaveTextContent("Tous les jeudis")

    await saveIsRefused()
    hear()
    await screen.findByText(/^Cet événement n’existe plus, mais d’autres/)
    expect(shownDates()).toHaveLength(9)
    expect(await repeatLine()).toHaveTextContent("Jamais")

    // Now the student knows, and adds this date alone.
    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates()).toHaveLength(10)
    expect(await stored()).toHaveLength(10)
  })

  it("does not add a date again that the form calls changed, and is deleted since", async () => {
    const { write, stored, hearNothing, hear } = await openLateTab()
    await act(() => write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await fill("Titre", "Match")
    await act(() => editSeries(write, "10-29", rename, "this"))
    await screen.findByText(CHANGED)
    hearNothing()
    await editSeries(write, "10-29", deletion, "this")

    await saveIsRefused()
    expect(await stored()).toHaveLength(9)
    hear()
    await screen.findByText(/^Cet événement n’existe plus, mais d’autres/)
    expect(field("Titre")).toHaveValue("Match")
    expect(await stored()).toHaveLength(9)

    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    expect(await stored()).toContain("10-29 Match")
  })

  it("does not add an ordinary event again that the form still has", async () => {
    const { write, stored, hearNothing, hear } = await openLateTab()
    await act(() =>
      write((tx) => tx.add("personalEvents", { ...BASKET, repeat: null })),
    )
    await openDate("2026-10-12", "Jeudi 15 octobre")
    await click("Modifier")
    await fill("Titre", "Match")
    hearNothing()
    await write((tx) => tx.remove("personalEvents", BASKET.id))

    await saveIsRefused()
    expect(await stored()).toEqual([])
    hear()
    await screen.findByText(/^Cet événement n’existe plus\. Enregistrez-le/)
    expect(field("Titre")).toHaveValue("Match")

    await questionTakesAnswers()
    await click("Enregistrer")
    await formIsClosed()
    expect(await stored()).toEqual(named(["10-15"], "Match"))
  })
})

describe("a date that is back before the timer of a tab at rest runs", () => {
  const mark = { ...hideDate("2026-10-29"), id: "hidden-29" }
  const leaveFor = async (write: Write, time: number) => {
    // The timer itself never runs here.
    missing.time = 30_000
    await act(() => write((tx) => tx.add("dateMarks", mark)))
    expect(shownDates()).toHaveLength(9)
    vi.setSystemTime(new Date(NOW.getTime() + time))
    await act(() => write((tx) => tx.remove("dateMarks", mark.id)))
    expect(shownDates()).toHaveLength(10)
  }
  const openForm = async () => {
    const tab = await openLateTab()
    await act(() => tab.write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await fill("Titre", "Match")
    return tab
  }

  it("is gone for the form", async () => {
    const { write, stored } = await openForm()
    await leaveFor(write, 30_000)
    await screen.findByText(CHANGED)
    const before = await stored()
    await saveIsRefused()
    expect(await stored()).toEqual(before)
    expect(field("Titre")).toHaveValue("Match")
  })

  it("is gone for the question over the form", async () => {
    const { write, stored } = await openForm()
    await pickRepeat(/^Tous les jours/)
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await questionTakesAnswers()
    await leaveFor(write, 30_000)
    const before = await stored()
    await click("Enregistrer")
    await screen.findByText(NOT_SAVED)
    expect(screen.queryByText("Modifier « Basket » ?")).toBeNull()
    expect(await stored()).toEqual(before)
  })

  it("is still there for the form, when it was only a moment", async () => {
    const { write } = await openForm()
    await leaveFor(write, 29_000)
    expect(screen.queryByText(CHANGED)).toBeNull()
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
  })
})
