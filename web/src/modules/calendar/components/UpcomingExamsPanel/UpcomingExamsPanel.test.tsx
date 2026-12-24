import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import {
  switchWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../../store/calendarStore"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
  readEvents,
} from "../../testing/workspace"
import { UpcomingExamsPanel } from "./UpcomingExamsPanel"

const TOKEN = "token-one"
const DISMISS = "Retirer Examen Réseaux des examens"

/** Two exams of one subject: the student has to say which ones. */
const addExams = async () => {
  await workspaceActions.addCalendar({ token: TOKEN, name: "L3 Info" })
  const exams = ["14", "15"].map((day) =>
    makeEventData({
      uid: day,
      title: "Examen Réseaux",
      start: `2026-12-${day}T08:30:00.000Z`,
      end: `2026-12-${day}T10:30:00.000Z`,
    }),
  )
  await workspaceActions.applySyncResults(
    [makeSynced(TOKEN, "L3 Info", exams)],
    "2026-12-14T07:00:00.000Z",
  )
}

function Panel() {
  useWorkspaceStore()
  return (
    <UpcomingExamsPanel
      events={readEvents()}
      goneExams={[]}
      now={new Date("2026-12-14T07:00:00.000Z")}
      onOpenEvent={() => {}}
    />
  )
}

it("leaves alone the exams of a calendar that came under the question", async () => {
  const user = userEvent.setup()
  const backend = await openTestWorkspace()
  await addExams()
  renderWithProviders(<Panel />)
  await user.click(screen.getAllByRole("button", { name: DISMISS })[0]!)
  await screen.findByRole("dialog", { name: "Pas un examen" })

  // An account starts with a copy: its calendars have the same ids.
  await act(() => switchWorkspace(() => Promise.resolve({ ...backend })))
  await user.click(screen.getByRole("button", { name: "OK" }))
  await waitFor(() =>
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "outdated",
    }),
  )
  // Both are still exams, once the question has gone.
  expect(await screen.findAllByRole("button", { name: DISMISS })).toHaveLength(
    2,
  )
})
