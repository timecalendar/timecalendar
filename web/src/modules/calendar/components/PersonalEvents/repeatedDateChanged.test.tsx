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
import {
  deletion,
  edit as editSeries,
  moveBy,
  rename,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { createMemoryBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import { openElsewhere, OTHER_PLACES } from "../../testing/elsewhere"
import {
  field,
  fill,
  formIsClosed,
  pickRepeat,
  repeatLine,
  storedEvents,
} from "../../testing/repeatForm"
import {
  button,
  click,
  openDate,
  questionTakesAnswers,
  shownDates,
} from "../../testing/seriesScreen"
import { BASKET, hideDate, ON_FRIDAY } from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"

// The date of the form is still in the calendar, and belongs to another event now: another
// place changed it. The practice is on every Thursday from 15 October to 17 December 2026,
// ten times, and the form is the one of the 29th.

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

const CHANGED = "Cet événement a changé. Rouvrez-le pour continuer."
const NOT_SAVED =
  "Cet événement a changé entre-temps. Votre modification n’a pas été enregistrée."
const HOUR = 1 / 24
/** "Jamais" on another device. */
const never: Parameters<typeof editSeries>[2] = (opened) => ({
  do: "change",
  form: { opened, saved: opened },
  repeat: null,
})

type Place = Awaited<ReturnType<typeof openElsewhere>>

/** Opens the form of the 29th, and writes a new title and a new repetition there. */
const typeInForm = async ({ write, elsewhere }: Place) => {
  await elsewhere(() => write((tx) => tx.add("personalEvents", BASKET)))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await fill("Titre", "Match")
  await pickRepeat(/^Tous les jours/)
  await click("Nombre de fois")
  await userEvent.clear(field("Nombre de fois"))
  await userEvent.type(field("Nombre de fois"), "4")
}
const showsWhatWasTyped = async () => {
  expect(field("Titre")).toHaveValue("Match")
  expect(await repeatLine()).toHaveTextContent("Tous les jours")
  expect(field("Nombre de fois")).toHaveValue("4")
}
const saves = async () => {
  await click("Enregistrer")
  await screen.findByText("Modifier « Basket » ?")
  await questionTakesAnswers()
  await userEvent.keyboard("{Enter}")
  await formIsClosed()
}
/** Every message that shows, also for a moment. */
const watchAlerts = () => {
  const alerts = new Set<string>()
  const observer = new MutationObserver(() => {
    for (const { textContent } of screen.queryAllByRole("alert"))
      alerts.add(textContent)
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return {
    alerts,
    stop: () => observer.disconnect(),
  }
}

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(() => {
  toast.dismiss()
  missing.time = 500
  vi.setSystemTime(new Date("2026-10-14T08:00:00Z"))
  return () => vi.useRealTimers()
})

const single =
  (what: typeof rename, answer: "this" | "all" | "following") =>
  async ({ write, elsewhere }: Place, day = "10-29") => {
    await elsewhere(() => editSeries(write, day, what, answer))
  }
const CHANGES: [string, (place: Place) => Promise<void>][] = [
  ["it got another title alone", single(rename, "this")],
  ["it moved to another day alone", single(moveBy(1), "this")],
  ["the series was cut on it", single(rename, "following")],
  [
    "the series was cut before it",
    (place) => single(rename, "following")(place, "10-22"),
  ],
  [
    "all of the series moved to another day",
    (place) => single(moveBy(1), "all")(place, "10-15"),
  ],
  [
    "the series was deleted, and the undo made it again",
    async ({ write, elsewhere }) => {
      const undo = await elsewhere(() =>
        editSeries(write, "10-15", deletion, "all"),
      )
      await screen.findByText(/^Cet événement n’existe plus/)
      await elsewhere(() => write(undo))
      expect(storedEvents().map(({ id }) => id)).not.toContain(BASKET.id)
    },
  ],
]

describe.each(OTHER_PLACES)("a date that changed elsewhere, %s", (_, open) => {
  it.each(CHANGES)("is not added again: %s", async (_, change) => {
    const place = await openElsewhere(open)
    await typeInForm(place)
    await change(place)
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(CHANGED),
    )
    await showsWhatWasTyped()
    const before = { dates: shownDates(), rows: storedEvents() }
    await click("Enregistrer")
    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument()
    expect(shownDates()).toEqual(before.dates)
    expect(storedEvents()).toEqual(before.rows)
    // It stays open, with all that was typed.
    await showsWhatWasTyped()
    expect(await button("Enregistrer")).toBeEnabled()
  })

  it.each([
    ["it moved alone", "10-29", moveBy(1), "this"],
    ["the series was cut before it", "10-22", rename, "following"],
    ["it was deleted", "10-29", deletion, "this"],
  ] as const)(
    "is not taken back by the form, once the other place undoes: %s",
    async (_, day, what, answer) => {
      const place = await openElsewhere(open)
      const { write, elsewhere } = place
      await typeInForm(place)
      const before = shownDates()
      const undo = await elsewhere(() => editSeries(write, day, what, answer))
      await screen.findByRole("alert")
      await elsewhere(() => write(undo))
      expect(await screen.findByText(CHANGED)).toBeVisible()
      await click("Enregistrer")
      await screen.findByText(NOT_SAVED)
      expect(shownDates()).toEqual(before)
      expect(field("Titre")).toHaveValue("Match")
    },
  )

  it("still works when all of the series has new hours", async () => {
    const place = await openElsewhere(open)
    const { write, elsewhere } = place
    await typeInForm(place)
    const { alerts, stop } = watchAlerts()
    await elsewhere(() => editSeries(write, "10-15", moveBy(HOUR), "all"))
    await questionTakesAnswers()
    stop()
    expect([...alerts]).toEqual([])
    await showsWhatWasTyped()
    await saves()
    expect(shownDates().filter((date) => date.endsWith("Match"))).toHaveLength(
      4,
    )
    expect(
      shownDates().filter((date) => date.startsWith("10-29")),
    ).toHaveLength(1)
  })
})

it("loses nothing that was picked while its new event is on its way", async () => {
  missing.time = 3000
  const place = await openElsewhere(OTHER_PLACES[0][1])
  const { write } = place
  await typeInForm(place)
  const { alerts, stop } = watchAlerts()
  // An edit can reach the screen in two steps: first the date is hidden.
  const mark = hideDate("2026-10-29")
  await act(() =>
    write((tx) => tx.add("dateMarks", { ...mark, id: "hidden-29" })),
  )
  await waitFor(() => expect(shownDates()).toHaveLength(9))
  await click("Enregistrer")
  await screen.findByText(NOT_SAVED)
  await act(() =>
    write((tx) =>
      tx.add("personalEvents", {
        ...ON_FRIDAY,
        id: "friday-30",
        time: {
          start: "2026-10-30T17:30:00.000Z",
          end: "2026-10-30T19:00:00.000Z",
        },
        partOf: mark.date,
      }),
    ),
  )
  await screen.findByText(CHANGED)
  stop()
  expect([...alerts]).toEqual([CHANGED])
  await showsWhatWasTyped()
  expect(shownDates()).toHaveLength(10)
})

/** All the dates go to the next day, then back to their day at another hour. */
const leaveAndComeBack = async (write: Write) => {
  await act(() => editSeries(write, "10-15", moveBy(1), "all"))
  expect(shownDates()[2]).toBe("10-30 18:30 Basket")
  await act(() => editSeries(write, "10-16", moveBy(-23 * HOUR), "all"))
  expect(shownDates()[2]).toBe("10-29 19:30 Basket")
  return shownDates()
}

describe("a question, while its date is away for a moment", () => {
  it("of the form writes nothing", async () => {
    missing.time = 3000
    const { write, elsewhere } = await openElsewhere(OTHER_PLACES[0][1])
    await elsewhere(() => write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await pickRepeat(/^Jamais/)
    await click("Enregistrer")
    await screen.findByText("Supprimer les dates suivantes ?")
    await questionTakesAnswers()
    const before = await leaveAndComeBack(write)
    await click("Supprimer")
    await screen.findByText(NOT_SAVED)
    expect(screen.queryByText("Supprimer les dates suivantes ?")).toBeNull()
    expect(shownDates()).toEqual(before)
  })

  it.each([
    ["at once", 0],
    ["while its details close", 550],
  ])("of the details deletes nothing: %s", async (_, wait) => {
    const { write, elsewhere } = await openElsewhere(OTHER_PLACES[0][1])
    await elsewhere(() => write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Supprimer")
    await userEvent.click(
      await screen.findByRole("radio", { name: "Tous les événements" }),
    )
    await questionTakesAnswers()
    const confirm = await button("Supprimer 10 événements")
    const before = await leaveAndComeBack(write)
    await act(() => new Promise((resolve) => setTimeout(resolve, wait)))
    fireEvent.click(confirm)
    await screen.findByText(NOT_SAVED)
    expect(shownDates()).toEqual(before)
  })
})

it("does not add a series again that came back, before the screen hears of it", async () => {
  const backend = createMemoryBackend()
  const write: Write = (work) => writeWorkspace(backend, work)
  let isLate = false
  const late: (() => void)[] = []
  await openTestWorkspace({
    ...backend,
    watch: (table, send, fail) =>
      backend.watch(
        table,
        (rows) => {
          if (isLate) late.push(() => send(rows))
          else send(rows)
        },
        fail,
      ),
  })
  await act(() => write((tx) => tx.add("personalEvents", BASKET)))
  await openDate("2026-10-26", "Jeudi 29 octobre")
  await click("Modifier")
  await repeatLine()
  const undo = await act(() => editSeries(write, "10-15", deletion, "all"))
  await screen.findByText(/^Cet événement n’existe plus\. Enregistrez-le/)
  isLate = true
  await write(undo)
  await editSeries(write, "10-29", deletion, "this")
  expect(shownDates()).toEqual([])
  expect(await repeatLine()).toHaveTextContent("Tous les jeudis")

  await click("Enregistrer")
  await screen.findByText(NOT_SAVED)
  isLate = false
  act(() => late.forEach((send) => send()))
  await screen.findByText(/^Cet événement n’existe plus, mais d’autres/)
  expect(shownDates()).toHaveLength(9)
  expect(await repeatLine()).toHaveTextContent("Jamais")

  // Now the student knows, and adds this date alone.
  await questionTakesAnswers()
  await click("Enregistrer")
  await formIsClosed()
  expect(shownDates()).toHaveLength(10)
  expect(storedEvents().filter(({ repeat }) => repeat)).toHaveLength(1)
})

describe("what is over the form", () => {
  const renameElsewhere = ({ write, elsewhere }: Place) =>
    elsewhere(() => editSeries(write, "10-29", rename, "this"))
  const savesNothing = async () => {
    const before = shownDates()
    await questionTakesAnswers()
    await click("Enregistrer")
    await screen.findByText(NOT_SAVED)
    expect(shownDates()).toEqual(before)
    expect(field("Titre")).toHaveValue("Match")
  }

  it("the page of a custom rule stays, and its rule is not saved", async () => {
    const place = await openElsewhere(OTHER_PLACES[0][1])
    await typeInForm(place)
    await pickRepeat(/^Personnaliser/)
    await renameElsewhere(place)
    await waitFor(() => expect(screen.getByText(CHANGED)).toBeInTheDocument())
    await click("Appliquer")
    expect(await repeatLine()).toHaveTextContent("Tous les jours")
    await savesNothing()
  })

  it("the question is over, and gives the form back", async () => {
    const place = await openElsewhere(OTHER_PLACES[0][1])
    await typeInForm(place)
    await click("Enregistrer")
    await screen.findByText("Modifier « Basket » ?")
    await renameElsewhere(place)
    await waitFor(() => expect(screen.getByText(CHANGED)).toBeInTheDocument())
    const before = shownDates()
    await questionTakesAnswers()
    await userEvent.keyboard("{Enter}")
    await screen.findByText(NOT_SAVED)
    expect(screen.queryByText("Modifier « Basket » ?")).toBeNull()
    expect(shownDates()).toEqual(before)
    toast.dismiss()
    await waitFor(() => expect(screen.queryByText(NOT_SAVED)).toBeNull())
    await savesNothing()
  })
})

it("goes on with a date that is back at once", async () => {
  missing.time = 1500
  const place = await openElsewhere(OTHER_PLACES[0][1])
  const { write } = place
  await typeInForm(place)
  const { alerts, stop } = watchAlerts()
  const mark = { ...hideDate("2026-10-29"), id: "hidden-29" }
  await act(() => write((tx) => tx.add("dateMarks", mark)))
  await waitFor(() => expect(shownDates()).toHaveLength(9))
  await act(() => write((tx) => tx.remove("dateMarks", mark.id)))
  // Longer than it can be missing.
  await act(() => new Promise((resolve) => setTimeout(resolve, 1600)))
  stop()
  expect([...alerts]).toEqual([])
  await showsWhatWasTyped()
  await saves()
  expect(shownDates()).toContain("10-29 18:30 Match")
})

describe.each(OTHER_PLACES)("an event that did not repeat, %s", (_, open) => {
  const LONE = {
    ...BASKET,
    id: "lone",
    time: {
      start: "2026-10-29T17:30:00.000Z",
      end: "2026-10-29T19:00:00.000Z",
    },
    repeat: null,
  }
  /** Every week at the same hour in Paris: the winter time starts on 25 October. */
  const repeats = (from: "2026-10-22" | "2026-10-28" | "2026-10-29") => {
    const hour = from === "2026-10-22" ? 16 : 17
    return {
      time: {
        start: `${from}T${hour}:30:00.000Z`,
        end: `${from}T${hour + 1}:30:00.000Z`,
      },
      repeat: { ...BASKET.repeat!, from },
    }
  }

  it.each([
    ["on its day, and asks which dates to change", "2026-10-29", false],
    ["on other days, and has changed", "2026-10-28", true],
  ] as const)("repeats since, %s", async (_, from, hasChanged) => {
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write((tx) => tx.add("personalEvents", LONE)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await fill("Titre", "Match")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", "lone", repeats(from))),
    )
    const before = shownDates()
    if (hasChanged) await screen.findByText(CHANGED)
    await click("Enregistrer")
    await screen.findByText(hasChanged ? NOT_SAVED : "Modifier « Basket » ?")
    expect(shownDates()).toEqual(before)
    expect(field("Titre")).toHaveValue("Match")
  })

  // The event that is left has its id, and is on another day.
  it.each([
    ["is added again when nothing is left of it", false],
    ["is not added again when it is still there alone", true],
  ])("repeated, and stopped before it: %s", async (_, isAlone) => {
    const { write, elsewhere } = await openElsewhere(open)
    await elsewhere(() => write((tx) => tx.add("personalEvents", LONE)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await fill("Titre", "Match")
    await elsewhere(() =>
      write((tx) => tx.set("personalEvents", "lone", repeats("2026-10-22"))),
    )
    if (isAlone)
      await elsewhere(() => editSeries(write, "10-29", rename, "this"))
    await elsewhere(() => editSeries(write, "10-22", never, "following"))
    const left = [
      "10-22 18:30 Basket",
      ...(isAlone ? ["10-29 18:30 Handball"] : []),
    ]
    expect(shownDates()).toEqual(left)
    await screen.findByRole("alert")
    await click("Enregistrer")
    if (isAlone) {
      await screen.findByText(NOT_SAVED)
      expect(shownDates()).toEqual(left)
    } else {
      await formIsClosed()
      // With the rule that the form showed last, like a series that is gone.
      expect(shownDates().slice(0, 3)).toEqual([
        ...left,
        "10-29 18:30 Match",
        "11-05 18:30 Match",
      ])
    }
  })
})

describe("a series that comes back under a new id", () => {
  it("keeps the form of a new event while the date is not there", async () => {
    const { write, elsewhere } = await openElsewhere(OTHER_PLACES[0][1])
    await elsewhere(() => write((tx) => tx.add("personalEvents", BASKET)))
    await openDate("2026-10-26", "Jeudi 29 octobre")
    await click("Modifier")
    await repeatLine()
    const undo = await elsewhere(() =>
      editSeries(write, "10-15", deletion, "all"),
    )
    await screen.findByText(/^Cet événement n’existe plus\. Enregistrez-le/)
    const written = await elsewhere(() => write(() => Promise.resolve()))
    await elsewhere(() =>
      write(async (tx) => {
        await undo(tx)
        const inside: Write = async (work) => ({
          ...written,
          value: await work(tx),
        })
        await editSeries(inside, "10-29", deletion, "this")
      }),
    )
    await screen.findByText(/^Cet événement n’existe plus, mais d’autres/)
    expect(await repeatLine()).toHaveTextContent("Jamais")
    await click("Enregistrer")
    await formIsClosed()
    expect(shownDates()).toHaveLength(10)
    expect(storedEvents().filter(({ repeat }) => repeat)).toHaveLength(1)
  })
})
