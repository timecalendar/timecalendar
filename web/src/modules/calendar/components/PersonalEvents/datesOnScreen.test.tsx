import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { Day } from "@timecalendar/client-core/events"
import { useRef } from "react"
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
import type { StoredEvents } from "../../business/eventDates"
import { useEventSelection } from "../../business/useEventSelection"
import { usePersonalEventForm } from "../../business/usePersonalEventForm"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useTimetableNavigation } from "../../business/useTimetableNavigation"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { useWorkspaceStore } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import type { CalendarViewMode } from "../../types"
import {
  BASKET,
  DENTIST,
  hideDate,
  ON_FRIDAY,
  storeSeries,
} from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"
import { CalendarViewportUI } from "../CalendarViewportUI"
import { PrintScheduleViewUI } from "../PrintScheduleView/PrintScheduleViewUI"
import { PersonalEventDialogs } from "./PersonalEventDialogs"

// A series on the screens themselves.

/** Two dates in one week: the one of 22 October is moved to Tuesday 27. */
const ON_TUESDAY = {
  ...ON_FRIDAY,
  time: { start: "2026-10-27T17:30:00Z", end: "2026-10-27T19:00:00Z" },
}
/** An event that does not repeat, the day between them. */
const ON_WEDNESDAY = {
  ...DENTIST,
  time: { start: "2026-10-28T09:00:00Z", end: "2026-10-28T09:30:00Z" },
}

let otherTab: WorkspaceBackend
const store = (added: Partial<StoredEvents>) =>
  act(() => storeSeries(otherTab, added))

function Page({
  day,
  view = "agenda",
  mobile = false,
}: {
  day: Day
  view?: CalendarViewMode
  mobile?: boolean
}) {
  const taskEditing = useTaskEditing()
  const { events, tasks } = useWorkspaceEvents(taskEditing.edited)
  const navigation = useTimetableNavigation({
    events,
    view,
    mobile,
    initialAnchor: () => new Date(`${day}T00:00:00`),
  })
  const selection = useEventSelection(events, navigation.goTo)
  const form = usePersonalEventForm()
  const mainRef = useRef<HTMLElement>(null)
  const { anchor, timelineView, weekEvents } = navigation
  return (
    <main ref={mainRef} tabIndex={-1}>
      <button onClick={() => navigation.goTo(new Date(2026, 9, 15))}>
        First week
      </button>
      <CalendarViewportUI
        weekEvents={weekEvents}
        events={events}
        view={timelineView}
        anchorDate={anchor}
        now={new Date("2026-10-12T00:00:00")}
        mobile={mobile}
        showCalendar={false}
        onSelectEvent={selection.openEvent}
        onJumpTo={navigation.goTo}
      />
      <PersonalEventDialogs
        selection={selection}
        form={form}
        onPlaced={navigation.goTo}
        mainRef={mainRef}
        tasks={tasks}
        taskEditing={taskEditing}
      />
      <PrintScheduleViewUI
        title="Mon calendrier"
        events={weekEvents}
        view={timelineView}
        anchorDate={anchor}
      />
    </main>
  )
}

const tileOn = (day: string) =>
  within(screen.getByRole("region", { name: day })).getByRole("button")

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(async () => {
  otherTab = await openTestWorkspace()
  await store({ rows: [BASKET, ON_TUESDAY], marks: [hideDate("2026-11-05")] })
})

describe("the dates of a series on screen", () => {
  it("are apart in the week and on paper", () => {
    const error = vi.spyOn(console, "error")
    renderWithProviders(<Page day="2026-10-26" />)
    expect(tileOn("Mardi 27 octobre")).toHaveTextContent("18:30")
    expect(tileOn("Jeudi 29 octobre")).toHaveTextContent("18:30")
    const paper = within(screen.getByTestId("print-schedule"))
    expect(paper.getAllByText("Basket")).toHaveLength(2)
    // React says it when two rows have one key.
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it("open their own details, and give the focus back to their tile", async () => {
    renderWithProviders(<Page day="2026-10-26" />)
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    const details = await screen.findByRole("dialog")
    expect(details).toHaveTextContent(/jeudi 29 octobre/i)
    expect(details).not.toHaveTextContent(/27 octobre/)
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(tileOn("Jeudi 29 octobre")).toHaveFocus()
  })

  it("close their details when another tab removes them, and the focus goes on", async () => {
    renderWithProviders(<Page day="2026-10-26" />)
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await screen.findByRole("dialog")
    await store({ marks: [hideDate("2026-10-29")] })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(tileOn("Mardi 27 octobre")).toBeInTheDocument()
    expect(
      screen.queryByRole("region", { name: "Jeudi 29 octobre" }),
    ).toBeNull()
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus())
  })

  it("say that they repeat, on screen and on paper", async () => {
    await store({ rows: [ON_WEDNESDAY] })
    renderWithProviders(<Page day="2026-10-26" />)
    const paper = within(screen.getByTestId("print-schedule"))
    for (const day of ["Mardi 27 octobre", "Jeudi 29 octobre"])
      expect(tileOn(day)).toHaveAccessibleName(/se répète/)
    expect(tileOn("Mercredi 28 octobre")).not.toHaveAccessibleName(/répète/)
    expect(
      // Paper is not on screen.
      paper.getAllByRole("img", { name: "se répète", hidden: true }),
    ).toHaveLength(2)
  })

  it.each<[string, string, string[]]>([
    [
      "a date",
      "Jeudi 29 octobre",
      ["Tous les jeudis, jusqu’au 17 décembre 2026"],
    ],
    [
      "a changed date",
      "Mardi 27 octobre",
      ["Tous les jeudis, jusqu’au 17 décembre 2026", "Modifié pour cette date"],
    ],
  ])(
    "give the rule of %s, and nothing to change it with",
    async (_name, day, lines) => {
      renderWithProviders(<Page day="2026-10-26" />)
      await userEvent.click(tileOn(day))
      const details = await screen.findByRole("dialog")
      for (const line of lines) expect(details).toHaveTextContent(line)
      if (lines.length === 1) expect(details).not.toHaveTextContent(/Modifié/)
      // Both would write the whole series, or take the day out of it.
      for (const name of ["Modifier", "Supprimer"])
        expect(within(details).queryByRole("button", { name })).toBeNull()
    },
  )

  it("with a rule that this version does not know, say so on the only date", async () => {
    const repeat = { unit: "moon" }
    await store({ rows: [{ ...ON_WEDNESDAY, repeat }] })
    renderWithProviders(<Page day="2026-10-26" />)
    await userEvent.click(tileOn("Mercredi 28 octobre"))
    const details = await screen.findByRole("dialog")
    expect(details).toHaveTextContent(
      "Répétition non prise en charge par cette version",
    )
    expect(
      within(details).queryByRole("button", { name: "Modifier" }),
    ).toBeNull()
  })

  it("take a task on a changed date only", async () => {
    const add = () =>
      screen.queryByRole("button", { name: "Ajouter une tâche" })
    renderWithProviders(<Page day="2026-10-26" />)
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await screen.findByRole("dialog")
    expect(add()).toBeNull()
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await userEvent.click(tileOn("Mardi 27 octobre"))
    await screen.findByRole("dialog")
    expect(add()).toBeVisible()
  })

  it.each([
    ["the agenda", "agenda", false],
    ["a phone", "week", true],
    ["a day of the grid", "day", false],
  ] as const)(
    "are the way out of an empty week: %s",
    async (_name, view, mobile) => {
      renderWithProviders(<Page day="2026-11-05" view={view} mobile={mobile} />)
      const jump = await screen.findByRole("button", {
        name: "Aller à la semaine du 9 novembre",
      })
      await userEvent.click(jump)
      // That week has a date.
      await waitFor(() => expect(jump).not.toBeInTheDocument())
    },
  )
})

describe("the tasks of an event that starts to repeat elsewhere", () => {
  const { time, repeat } = BASKET
  /** The event is on Thursday 22 only. Then it repeats from Thursday 15. */
  const open = async () => {
    otherTab = await openTestWorkspace()
    await store({
      rows: [
        {
          ...BASKET,
          repeat: null,
          time: {
            start: "2026-10-22T16:30:00.000Z",
            end: "2026-10-22T18:00:00.000Z",
          },
        },
      ],
    })
    renderWithProviders(<Page day="2026-10-22" />)
    await userEvent.click(tileOn("Jeudi 22 octobre"))
    await userEvent.click(
      await screen.findByRole("button", { name: "Ajouter une tâche" }),
    )
    await userEvent.type(field(), "Chaussures")
  }
  const field = () => screen.getByRole("textbox", { name: "Nouvelle tâche" })
  const change = (changes: Partial<typeof BASKET>) =>
    act(() =>
      writeWorkspace(otherTab, (tx) =>
        tx.set("personalEvents", BASKET.id, changes),
      ),
    )
  const makeWeekly = () => change({ time, repeat })
  const closeDetails = async () => {
    await userEvent.click(screen.getByRole("button", { name: "sheet.close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  }
  const state = () => useWorkspaceStore.getState()
  let reported: { mockRestore: () => void }
  beforeEach(() => {
    reported = vi.spyOn(console, "error").mockReturnValue()
    return () => reported.mockRestore()
  })

  it("are not saved on another day, and what was typed stays in its field", async () => {
    await open()
    await makeWeekly()
    await waitFor(() => expect(state().failure).toEqual({ reason: "failed" }))
    // The details stay on the day that was opened.
    expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 22 octobre/i)
    expect(field()).toHaveValue("Chaussures")
    await userEvent.type(field(), "{Enter}")
    await waitFor(() => expect(field()).toHaveValue("Chaussures"))
    expect(state().tasks).toEqual([])

    await closeDetails()
    await userEvent.click(tileOn("Jeudi 22 octobre"))
    await screen.findByRole("dialog")
    expect(field()).toHaveValue("Chaussures")
    expect(state().tasks).toEqual([])
  })

  it("stay with their date, and only the student saves them once it is gone", async () => {
    await open()
    await makeWeekly()
    await waitFor(() => expect(state().failure).toEqual({ reason: "failed" }))
    // Every other date has its own field.
    await closeDetails()
    await userEvent.click(screen.getByRole("button", { name: "First week" }))
    await userEvent.click(tileOn("Jeudi 15 octobre"))
    await screen.findByRole("dialog")
    expect(screen.queryByRole("textbox")).toBeNull()
    // "Jamais", on the first date: only that one is left.
    await change({ repeat: null })
    await waitFor(() => expect(field()).toHaveValue("Chaussures"))
    await closeDetails()
    expect(state().tasks).toEqual([])

    await userEvent.click(tileOn("Jeudi 15 octobre"))
    await screen.findByRole("dialog")
    await userEvent.type(field(), "{Enter}")
    await waitFor(() =>
      expect(state().tasks).toMatchObject([
        { owner: BASKET.id, text: "Chaussures" },
      ]),
    )
  })

  it("are not saved when the series ends while its details are open", async () => {
    await open()
    await makeWeekly()
    await waitFor(() => expect(field()).toHaveValue("Chaussures"))
    await change({ repeat: null })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(state().tasks).toEqual([])
  })

  it("follow an event that shows once, as before", async () => {
    await open()
    await change({ time })
    expect(screen.getByRole("dialog")).toHaveTextContent(/jeudi 15 octobre/i)
    await closeDetails()
    await waitFor(() => expect(state().tasks).toHaveLength(1))
  })
})

describe("the details of an event that starts to repeat elsewhere", () => {
  const AT_NINE = {
    start: "2026-10-15T07:00:00.000Z",
    end: "2026-10-15T08:30:00.000Z",
  }
  const open = async () => {
    otherTab = await openTestWorkspace()
    const onThe22nd = {
      start: "2026-10-22T16:30:00.000Z",
      end: "2026-10-22T18:00:00.000Z",
    }
    await store({ rows: [{ ...BASKET, repeat: null, time: onThe22nd }] })
    renderWithProviders(<Page day="2026-10-22" />)
    await userEvent.click(tileOn("Jeudi 22 octobre"))
    return screen.findByRole("dialog")
  }
  const change = (changes: Partial<typeof BASKET>) =>
    act(() =>
      writeWorkspace(otherTab, (tx) =>
        tx.set("personalEvents", BASKET.id, changes),
      ),
    )
  const { repeat } = BASKET

  it("stay on their day, at its new hour, and close when it is hidden", async () => {
    const details = await open()
    await change({ time: AT_NINE, repeat })
    expect(details).toHaveTextContent(/jeudi 22 octobre/i)
    expect(details).toHaveTextContent("09:00")
    await store({ marks: [hideDate("2026-10-22")] })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("close when no date is on their day", async () => {
    await open()
    await change({
      time: AT_NINE,
      repeat: { ...repeat, until: "2026-10-15" },
    })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("stay on the day where the event moved before", async () => {
    const details = await open()
    await change({
      time: {
        start: "2026-10-29T16:30:00.000Z",
        end: "2026-10-29T18:00:00.000Z",
      },
    })
    expect(details).toHaveTextContent(/jeudi 29 octobre/i)
    await change({ time: BASKET.time, repeat })
    expect(details).toHaveTextContent(/jeudi 29 octobre/i)
  })
})

it("moves a task among those of its own event, on a first date that was changed", async () => {
  await store({ marks: [hideDate("2026-10-15")] })
  const { id } = BASKET
  await act(() =>
    writeWorkspace(otherTab, async (tx) => {
      for (const [text, owner, position] of [
        ["A", ON_TUESDAY.id, "a0"],
        ["B", id, "a0"],
        ["C", id, "a1"],
      ] as const)
        await tx.add("tasks", { id: text, owner, text, done: false, position })
    }),
  )
  renderWithProviders(<Page day="2026-10-26" />)
  await userEvent.click(tileOn("Mardi 27 octobre"))
  const texts = () =>
    screen
      .getAllByRole("button", { name: /^Modifier : / })
      .map(({ textContent }) => textContent)
  await waitFor(() => expect(texts()).toEqual(["A", "B", "C"]))
  // One task alone has no other place, and the first of the series cannot go up.
  expect(screen.queryByRole("button", { name: "Descendre : A" })).toBeNull()
  expect(screen.getByRole("button", { name: "Monter : B" })).toBeDisabled()
  await userEvent.click(screen.getByRole("button", { name: "Monter : C" }))
  await waitFor(() => expect(texts()).toEqual(["A", "C", "B"]))
  expect(screen.getByText("C : place 1 sur 2")).toBeInTheDocument()
})
