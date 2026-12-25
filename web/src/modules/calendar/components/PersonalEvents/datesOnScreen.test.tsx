import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { Day } from "@timecalendar/client-core/events"
import { useRef, useState } from "react"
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
import type { TimetableEvents } from "../../business/eventDates"
import { useEventSelection } from "../../business/useEventSelection"
import { usePersonalEventForm } from "../../business/usePersonalEventForm"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useTimetableNavigation } from "../../business/useTimetableNavigation"
import type { CalendarViewMode } from "../../types"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
  readTimetableOf,
  WEEKLY_SERIES,
} from "../../testing/weeklySeries"
import { openTestWorkspace } from "../../testing/workspace"
import { CalendarViewportUI } from "../CalendarViewportUI"
import { PrintScheduleViewUI } from "../PrintScheduleView/PrintScheduleViewUI"
import { PersonalEventDialogs } from "./PersonalEventDialogs"

// A series on the screens themselves: no storage has one yet.

/** Two dates in one week: the one of 22 October is moved to Tuesday 27. */
const TWICE_A_WEEK = {
  ...WEEKLY_SERIES,
  rows: [
    BASKET,
    {
      ...ON_FRIDAY,
      time: { start: "2026-10-27T17:30:00Z", end: "2026-10-27T19:00:00Z" },
    },
  ],
}
const WITHOUT_THURSDAY = {
  ...TWICE_A_WEEK,
  marks: [hideDate("2026-10-29"), hideDate("2026-11-05")],
}

function Page({
  day,
  view = "agenda",
  mobile = false,
}: {
  day: Day
  view?: CalendarViewMode
  mobile?: boolean
}) {
  const [events, setEvents] = useState<TimetableEvents>(
    readTimetableOf(TWICE_A_WEEK).events,
  )
  const taskEditing = useTaskEditing()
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
        tasks={{
          classes: [],
          personalEvents: new Map(),
          withoutOwner: [],
          isTimetableKnown: true,
          tasksOf: events.tasksOf,
        }}
        taskEditing={taskEditing}
      />
      <PrintScheduleViewUI
        title="Mon calendrier"
        events={weekEvents}
        view={timelineView}
        anchorDate={anchor}
      />
      <button
        onClick={() => setEvents(readTimetableOf(WITHOUT_THURSDAY).events)}
      >
        remove Thursday in another tab
      </button>
    </main>
  )
}

const tileOn = (day: string) =>
  within(screen.getByRole("region", { name: day })).getByRole("button")

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())
beforeEach(() => openTestWorkspace())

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

  it("close their details when they are removed, and the focus goes on", async () => {
    renderWithProviders(<Page day="2026-10-26" />)
    await userEvent.click(tileOn("Jeudi 29 octobre"))
    await screen.findByRole("dialog")
    act(() =>
      // The page is behind the details.
      screen
        .getByRole("button", { name: /^remove Thursday/, hidden: true })
        .click(),
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(tileOn("Mardi 27 octobre")).toBeInTheDocument()
    expect(
      screen.queryByRole("region", { name: "Jeudi 29 octobre" }),
    ).toBeNull()
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus())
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
