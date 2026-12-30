import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { CalendarWorkspacePage } from "../../pages/CalendarWorkspacePage"
import { workspaceActions } from "../../store/calendarStore"
import { answerNothingOffered } from "../../testing/clientConfiguration"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

// The whole screen, with a class and an event of the student's own that have the
// same name: hiding and marking read the timetable of the school only.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

// A Wednesday: on a Sunday, tomorrow is in a week that the agenda does not show.
const NOW = new Date("2026-10-14T08:00:00Z")

/** An hour of tomorrow, so that nothing here is ever in the past. */
const tomorrowAt = (hour: number) => {
  const date = new Date(NOW)
  date.setDate(date.getDate() + 1)
  date.setHours(hour, 0, 0, 0)
  return date
}
const classAt = (uid: string, title: string, hour: number) =>
  makeEventData({
    uid,
    title,
    start: tomorrowAt(hour).toISOString(),
    end: tomorrowAt(hour + 1).toISOString(),
    location: "Amphi B",
  })
const algo = classAt("algo", "Algorithmique", 9)
const maths = classAt("maths", "Mathématiques", 14)
const oral = classAt("oral", "Oral d’anglais", 16)

const refresh = (minute: number, ...events: (typeof algo)[]) =>
  workspaceActions.applySyncResults(
    [makeSynced("token", "L3", events)],
    new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  )
const addOwn = (title: string, hour: number) =>
  workspaceActions.addPersonalEvent({
    title,
    color: "#E91E63",
    time: { startsAt: tomorrowAt(hour), endsAt: tomorrowAt(hour + 1) },
    location: "Chez moi",
    description: null,
  })

const main = () => screen.getByRole("main")
const cards = (title: string) =>
  within(main()).queryAllByRole("button", { name: new RegExp(title) })

beforeEach(async () => {
  vi.setSystemTime(NOW)
  await openTestWorkspace()
  pointApiAtTestServer()
  answerNothingOffered()
  server.use(
    // The calendar is there, and its classes stay the saved ones.
    http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
      HttpResponse.json({
        calendars: [],
        statuses: [{ token: "token", status: "found" }],
      }),
    ),
  )
  await workspaceActions.addCalendar({ token: "token", name: "L3" })
  await refresh(1, algo, maths, oral)
  workspaceActions.setPreferences({ view: "agenda", sidebarOpen: true })
  await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
  await screen.findByRole("complementary", { name: /Calendriers/ })
})
afterEach(() => {
  workspaceActions.setPreferences({ view: "week" })
  vi.useRealTimers()
})

it("keeps an event whose title is a subject hidden by its name", async () => {
  await addOwn("Algorithmique", 18)
  await waitFor(() => expect(cards("Algorithmique")).toHaveLength(2))
  await workspaceActions.hideClass(algo, "subject")

  await waitFor(() => expect(cards("Algorithmique")).toHaveLength(1))
  expect(cards("Algorithmique")[0]).toHaveTextContent("Chez moi")
  act(() => void window.dispatchEvent(new Event("beforeprint")))
  const printed = screen.getByTestId("print-schedule")
  expect(printed).toHaveTextContent("Algorithmique")
  await userEvent.keyboard("{Control>}k{/Control}")
  await userEvent.type(await screen.findByRole("combobox"), "algo")
  expect(await screen.findAllByRole("option")).toHaveLength(1)
})

it("offers Hide on a class, and not on an event of the student's own", async () => {
  await addOwn("Piscine", 18)
  await waitFor(() => expect(cards("Piscine")).toHaveLength(1))
  await userEvent.click(cards("Piscine")[0]!)
  const details = within(await screen.findByRole("dialog"))
  expect(details.getByRole("button", { name: "Modifier" })).toBeVisible()
  expect(details.queryByRole("button", { name: "Options du cours" })).toBeNull()
  expect(screen.queryByText("Masquer")).toBeNull()
  await userEvent.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

  await userEvent.click(cards("Mathématiques")[0]!)
  const options = await screen.findByRole("button", {
    name: "Options du cours",
  })
  await userEvent.click(options)
  expect(await screen.findByRole("menuitem", { name: "Masquer" })).toBeVisible()
})

it("does not take the place of an exam that left the timetable", async () => {
  await workspaceActions.setEventExamStatus(maths, true, "occurrence")
  await addOwn("Mathématiques", 14)
  await refresh(2, algo, oral)
  const gone = await screen.findByRole("list", {
    name: "Absents de votre emploi du temps",
  })
  expect(gone).toHaveTextContent("Mathématiques")
  expect(within(gone).getAllByRole("listitem")).toHaveLength(1)
})
