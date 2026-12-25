import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import type { StoredEvents } from "../../business/eventDates"
import { useEventSelection } from "../../business/useEventSelection"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceDialogs } from "../../business/useWorkspaceDialogs"
import { useWorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import {
  BASKET,
  ON_FRIDAY,
  readTimetableOf,
  WEEKLY_SERIES,
} from "../../testing/weeklySeries"
import { WorkspaceDialogs } from "./WorkspaceDialogs"

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

type Rows = StoredEvents["rows"]

function Search({ rows, now }: { rows: Rows; now: string }) {
  const { events, tasks } = readTimetableOf({ ...WEEKLY_SERIES, rows })
  return (
    <WorkspaceDialogs
      dialogs={{ ...useWorkspaceDialogs(), searchOpen: true }}
      selection={useEventSelection(events, () => {})}
      subjects={useWorkspaceSubjects([])}
      distinctSubjects={[]}
      hidden={{ names: [], classes: [], gone: [] }}
      events={events}
      tasks={tasks}
      taskEvents={[]}
      taskEditing={useTaskEditing()}
      now={new Date(now)}
      showCalendarNames={false}
      onAdded={() => {}}
      onNewEvent={() => {}}
      onHidden={() => {}}
    />
  )
}

const BASKET_EXAM = { ...BASKET, exam: "forced" as const }
const FRIDAY_EXAM = { ...ON_FRIDAY, exam: "forced" as const }
/** A task gives a date an event of its own, here on the two dates left of the series. */
const withoutOtherDates = (): Rows => {
  const repeat = { ...BASKET_EXAM.repeat, until: "2026-10-22" }
  const ofFirst = {
    ...BASKET_EXAM,
    id: "thursday-15",
    repeat: null,
    partOf: { event: BASKET.id, day: "2026-10-15" as const },
  }
  return [{ ...BASKET_EXAM, repeat }, ofFirst, FRIDAY_EXAM]
}

const days = () =>
  screen
    .queryAllByRole("option")
    .map(({ textContent }) => /\d+ oct/.exec(textContent)?.[0])

describe("the search of the timetable, then with only the exams", () => {
  it.each<[string, Rows, string, string[], string[]]>([
    [
      "a changed date that is the exam, before it is the next one",
      [BASKET, FRIDAY_EXAM],
      "2026-10-12T00:00:00Z",
      ["15 oct"],
      ["23 oct"],
    ],
    [
      "a series of exams with a changed date that is not one",
      [BASKET_EXAM, ON_FRIDAY],
      "2026-10-20T00:00:00Z",
      ["23 oct"],
      ["29 oct"],
    ],
    [
      "one line for both",
      [BASKET_EXAM, FRIDAY_EXAM],
      "2026-10-20T00:00:00Z",
      ["23 oct"],
      ["23 oct"],
    ],
    [
      "two lines for two places",
      [BASKET_EXAM, { ...FRIDAY_EXAM, location: "Stade" }],
      "2026-10-20T00:00:00Z",
      ["23 oct", "29 oct"],
      ["23 oct", "29 oct"],
    ],
    [
      "one line for a series without an end",
      [{ ...BASKET_EXAM, repeat: { ...BASKET.repeat, until: null } }],
      "2026-10-20T00:00:00Z",
      ["22 oct"],
      ["22 oct"],
    ],
    [
      "a series whose dates all have a task",
      withoutOtherDates(),
      "2026-10-12T00:00:00Z",
      ["15 oct"],
      ["15 oct"],
    ],
  ])("shows %s", async (_name, rows, now, all, exams) => {
    renderWithProviders(<Search rows={rows} now={now} />)
    await userEvent.type(await screen.findByRole("combobox"), "basket")
    await waitFor(() => expect(days()).toEqual(all))
    await userEvent.click(screen.getByRole("button", { name: /examens/i }))
    await waitFor(() => expect(days()).toEqual(exams))
  })
})
