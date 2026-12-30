import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { toast } from "sonner"
import { Toaster } from "@timecalendar/design/components"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { CalendarWorkspacePage } from "../../pages/CalendarWorkspacePage"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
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

// The whole screen: what is hidden leaves every place at the same time. Finding
// a button in all of it takes time on a busy machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

/** An hour of today, at `offset` days. */
const at = (offset: number, hour: number) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  date.setHours(hour, 0, 0, 0)
  return date.toISOString()
}
const classAt = (uid: string, title: string, offset: number, hour: number) =>
  makeEventData({
    uid,
    title,
    start: at(offset, hour),
    end: at(offset, hour + 1),
  })
const algo = classAt("algo-1", "Algorithmique", 0, 9)
const algoLater = classAt("algo-2", "Algorithmique", 1, 9)
const maths = classAt("maths", "Mathématiques", 0, 14)

const refresh = (minute: number, ...events: (typeof algo)[]) =>
  workspaceActions.applySyncResults(
    [makeSynced("token", "L3", events)],
    new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  )

const main = () => screen.getByRole("main")
const printed = () => {
  act(() => void window.dispatchEvent(new Event("beforeprint")))
  return screen.getByTestId("print-schedule")
}
const openButton = (name: string) => screen.findByRole("button", { name })

/** Opens the class in the agenda and chooses Hide, with the keyboard. */
async function chooseHide(title: string) {
  const [card] = within(main()).getAllByRole("button", {
    name: new RegExp(title),
  })
  card!.focus()
  await userEvent.keyboard("{Enter}")
  const details = within(await screen.findByRole("dialog"))
  details.getByRole("button", { name: "Options du cours" }).focus()
  await userEvent.keyboard("{Enter}")
  const menu = within(await screen.findByRole("menu"))
  menu.getByRole("menuitem", { name: "Masquer" }).focus()
  await userEvent.keyboard("{Enter}")
}

beforeEach(async () => {
  toast.dismiss()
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
  await refresh(1, algo, algoLater, maths)
  workspaceActions.setPreferences({ view: "agenda", sidebarOpen: true })
  await renderWithProvidersAsync(
    <>
      <CalendarWorkspacePage />
      <Toaster />
    </>,
    { route: "/app" },
  )
  await screen.findByRole("complementary", { name: /Calendriers/ })
})
afterEach(() => workspaceActions.setPreferences({ view: "week" }))

describe("hiding a class", () => {
  it("leaves the agenda, the printed page and the search, and undo brings it back", async () => {
    expect(printed()).toHaveTextContent("Mathématiques")
    await chooseHide("Mathématiques")

    expect(await openButton("Événements masqués (1)")).toBeVisible()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(main()).not.toHaveTextContent("Mathématiques")
    expect(printed()).not.toHaveTextContent("Mathématiques")
    await waitFor(() => expect(main()).toHaveFocus())

    await userEvent.keyboard("{Control>}k{/Control}")
    const search = await screen.findByRole("combobox")
    await userEvent.type(search, "math")
    expect(screen.queryByRole("option")).toBeNull()
    await userEvent.keyboard("{Escape}{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    ;(await openButton("Annuler")).focus()
    await userEvent.keyboard("{Enter}")
    expect(await openButton("Événements masqués")).toBeVisible()
    expect(main()).toHaveTextContent("Mathématiques")
    expect(printed()).toHaveTextContent("Mathématiques")
  })

  it("asks which ones when several have the name, and hides them all", async () => {
    await chooseHide("Algorithmique")
    const dialog = await screen.findByRole("dialog", { name: "Masquer" })
    await userEvent.click(
      within(dialog).getByRole("radio", { name: "Toutes les séances" }),
    )
    await userEvent.keyboard("{Enter}")
    expect(await openButton("Événements masqués (1)")).toBeVisible()
    await waitFor(() => expect(main()).not.toHaveTextContent("Algorithmique"))
    expect(main()).toHaveTextContent("Mathématiques")

    // Firefox and Safari do not tell a button that is removed. The toasts then
    // keep the focus lost for as long as another one is shown.
    act(() => void toast("L3 ajouté", { duration: Infinity }))
    const untold = new AbortController()
    window.addEventListener("focusout", (e) => e.stopImmediatePropagation(), {
      capture: true,
      signal: untold.signal,
    })
    onTestFinished(() => untold.abort())
    ;(await openButton("Annuler")).focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(main()).toHaveTextContent("Algorithmique"))
    await waitFor(() => expect(main()).toHaveFocus())
  })

  it("lists what is hidden, and keeps the focus after Show again", async () => {
    await workspaceActions.hideClass(algo, "subject")
    await workspaceActions.hideClass(maths, "occurrence")
    await userEvent.click(await openButton("Événements masqués (2)"))
    const list = await screen.findByRole("dialog", {
      name: "Événements masqués",
    })
    const names = within(list).getByRole("list", { name: "Masqués par nom" })
    expect(names).toHaveTextContent("Algorithmique2 séances")

    await userEvent.click(
      within(list).getByRole("button", { name: /^Afficher Mathématiques/ }),
    )
    await waitFor(() =>
      expect(
        within(list).queryByRole("list", { name: "Masqués un par un" }),
      ).toBeNull(),
    )
    expect(list).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await openButton("Événements masqués (1)")).toHaveFocus()
    expect(main()).toHaveTextContent("Mathématiques")
  })

  it("keeps a class that left the timetable in the list, out of the count", async () => {
    await workspaceActions.hideClass(maths, "occurrence")
    await refresh(2, algo)
    await userEvent.click(await openButton("Événements masqués"))
    const gone = await screen.findByRole("list", {
      name: "Absents de votre emploi du temps",
    })
    await userEvent.click(within(gone).getByRole("button"))
    expect(await screen.findByText("Aucun événement masqué")).toBeVisible()
  })
})

describe("an exam that left the timetable", () => {
  it("has its own button, though another exam has its name", async () => {
    const exams = [3, 4].map((day) => classAt(`exam-${day}`, "Oral", day, 10))
    await refresh(2, algo, ...exams)
    for (const exam of exams)
      await workspaceActions.setEventExamStatus(exam, true, "occurrence")
    const namesOf = async () =>
      (await screen.findAllByRole("button", { name: /^Retirer Oral/ })).map(
        (button) => button.getAttribute("aria-label"),
      )
    const upcoming = await namesOf()
    expect(new Set(upcoming).size).toBe(2)
    await refresh(3, algo)
    expect(await screen.findByText(/^Le cours n’est plus dans/)).toBeVisible()
    expect(await namesOf()).toEqual(upcoming)
  })

  it("is listed with its name until the student removes it", async () => {
    const exam = classAt("exam", "Oral d’anglais", 3, 10)
    await refresh(2, algo, exam)
    await workspaceActions.setEventExamStatus(exam, true, "occurrence")
    await refresh(3, algo)
    const gone = await screen.findByRole("list", {
      name: "Absents de votre emploi du temps",
    })
    expect(gone).toHaveTextContent("Oral d’anglais")
    await userEvent.click(
      within(gone).getByRole("button", {
        name: /^Retirer Oral d’anglais, .* des examens$/,
      }),
    )
    await waitFor(() => expect(gone).not.toBeInTheDocument())
    expect(useWorkspaceStore.getState().classMarks).toMatchObject([
      { exam: null },
    ])
  })
})
