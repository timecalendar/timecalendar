import "fake-indexeddb/auto"
import { act, configure, screen, waitFor, within } from "@testing-library/react"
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
import {
  BASKETS,
  linesOf,
  named,
  THURSDAYS,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import { field, fill, formIsClosed } from "../../testing/repeatForm"
import {
  button,
  click,
  dateOn,
  openDate,
  questionTakesAnswers,
} from "../../testing/seriesScreen"
import { DENTIST } from "../../testing/weeklySeries"

// The form of 29 October is open, and an edit of this very page changes its date: a task
// that was being saved, or the undo of the edit before. The form follows it. The same thing
// from another place never does: see `changedDate.test.tsx`.

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."

const lines = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))
const undo = async (message: string) => {
  const notice = (await screen.findByText(message)).closest("li")!
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
}
const saves = async (answer: string) => {
  await click("Enregistrer")
  await userEvent.click(await screen.findByRole("radio", { name: answer }))
  await questionTakesAnswers()
  await userEvent.keyboard("{Enter}")
  await formIsClosed()
}
const saysNothing = async () => {
  // Longer than a date can be missing.
  await questionTakesAnswers()
  expect(screen.queryByText(CHANGED)).toBeNull()
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

describe.each(OTHER_PLACES)("the open form of a date, %s", (_name, open) => {
  beforeEach(async () => {
    toast.dismiss()
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write(storeContent(BASKETS)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
  })

  it("follows the first task, which makes the date an event of its own", async () => {
    await fill("Titre", "Match")
    const date = dateOn("2026-10-29")
    await act(() => workspaceActions.addTask(date, "Ball"))
    expect(lines()).toContain("10-29 Basket Ball")
    await saysNothing()
    expect(field("Titre")).toHaveValue("Match")
    await saves("Cet événement")
    await waitFor(() =>
      expect(lines()).toEqual([
        ...named(THURSDAYS.slice(0, 2)),
        "10-29 Match Ball",
        ...named(THURSDAYS.slice(3)),
      ]),
    )
  })

  it("follows the undo, which gives the date back to its first series", async () => {
    await fill("Titre", "Handball")
    await saves("Cet événement et les suivants")
    await waitFor(() => expect(lines()).toContain("10-29 Handball"))
    await click("Modifier")
    await fill("Titre", "Match")
    await undo("Événements modifiés")
    await waitFor(() => expect(lines()).toEqual(named(THURSDAYS)))
    await saysNothing()
    expect(field("Titre")).toHaveValue("Match")
    await saves("Cet événement")
    await waitFor(() =>
      expect(lines()).toEqual([
        ...named(THURSDAYS.slice(0, 2)),
        "10-29 Match",
        ...named(THURSDAYS.slice(3)),
      ]),
    )
  })

  describe("which all of them moved a week later", () => {
    beforeEach(async () => {
      await fill("Date de début", "2026-11-05")
      await saves("Tous les événements")
      await waitFor(() => expect(lines()).toContain("11-19 Basket"))
      await click("Modifier")
      expect(field("Date de début")).toHaveValue("2026-11-05")
    })

    it("shows its day again after the undo, with the hour that was typed", async () => {
      await fill("Heure de début", "20:00")
      await undo("Événements modifiés")
      await waitFor(() =>
        expect(field("Date de début")).toHaveValue("2026-10-29"),
      )
      expect(field("Heure de début")).toHaveValue("20:00")
      expect(field("Heure de fin")).toHaveValue("21:30")
      await saves("Cet événement")
      await waitFor(() => expect(lines()).toEqual(named(THURSDAYS)))
      const { personalEvents } = useWorkspaceStore.getState()
      expect(personalEvents.map(({ time }) => time.start)).toContain(
        "2026-10-29T19:00:00.000Z",
      )
    })

    it("keeps another day that was typed", async () => {
      await fill("Date de début", "2026-11-06")
      await undo("Événements modifiés")
      await waitFor(() => expect(lines()).toEqual(named(THURSDAYS)))
      await saysNothing()
      expect(field("Date de début")).toHaveValue("2026-11-06")
      await saves("Cet événement")
      await waitFor(() =>
        expect(lines().toSorted()).toEqual(
          named(["10-15", "10-22", "11-05", "11-06", "11-12"]),
        ),
      )
    })

    it("has nothing to lose after the undo", async () => {
      await undo("Événements modifiés")
      await waitFor(() =>
        expect(field("Date de début")).toHaveValue("2026-10-29"),
      )
      await click("Annuler")
      await formIsClosed()
    })
  })
})

it("keeps the day of an event that shows once, also when it moved elsewhere", async () => {
  toast.dismiss()
  const { write, elsewhere } = await openElsewhere(OTHER_PLACES[0][1])
  await elsewhere(() => write((tx) => tx.add("personalEvents", DENTIST)))
  await openDate("2026-10-26", "Mardi 27 octobre")
  await click("Modifier")
  const time = {
    start: "2026-10-28T09:00:00.000Z",
    end: "2026-10-28T09:30:00.000Z",
  }
  await elsewhere(() =>
    write((tx) => tx.set("personalEvents", DENTIST.id, { time })),
  )
  await saysNothing()
  expect(field("Date de début")).toHaveValue("2026-10-27")
  // Only what was typed is saved.
  await fill("Titre", "Orthodontiste")
  await click("Enregistrer")
  await formIsClosed()
  await waitFor(() => expect(lines()).toEqual(["10-28 Orthodontiste"]))
})

it("follows a task that is written while the fields are checked", async () => {
  toast.dismiss()
  const { write, elsewhere } = await openElsewhere(OTHER_PLACES[0][1])
  await elsewhere(() => write(storeContent(BASKETS)))
  // The task is stored, and the screen hears of it later.
  const early = useWorkspaceStore.getState()
  await act(() => workspaceActions.addTask(dateOn("2026-10-29"), "Ball"))
  const { personalEvents, dateMarks, tasks, moves } =
    useWorkspaceStore.getState()
  act(() => useWorkspaceStore.setState(early))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await fill("Titre", "Match")

  const save = await button("Enregistrer")
  act(() => {
    save.click()
    useWorkspaceStore.setState({ personalEvents, dateMarks, tasks, moves })
  })
  await screen.findByRole("radio", { name: "Cet événement" })
  await questionTakesAnswers()
  await userEvent.keyboard("{Enter}")
  await formIsClosed()
  await waitFor(() => expect(lines()).toContain("10-29 Match Ball"))
})
