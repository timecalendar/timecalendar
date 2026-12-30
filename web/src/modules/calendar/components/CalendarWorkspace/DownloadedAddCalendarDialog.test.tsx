import { onlineManager, QueryClient } from "@tanstack/react-query"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ErrorBoundary } from "react-error-boundary"
import { afterEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import type { TimetableEvents } from "../../business/eventDates"
import type { HiddenClasses } from "../../business/hiddenClasses"
import type { WorkspaceTasks } from "../../business/tasks"
import { useEventSelection } from "../../business/useEventSelection"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceDialogs } from "../../business/useWorkspaceDialogs"
import { useWorkspaceSubjects } from "../../business/useWorkspaceSubjects"
import { ADD_CALENDAR_DIALOG } from "./DownloadedAddCalendarDialog"
import { WorkspaceDialogs } from "./WorkspaceDialogs"

const emptyTasks: WorkspaceTasks = {
  classes: [],
  personalEvents: new Map(),
  withoutOwner: [],
  isTimetableKnown: true,
  tasksOf: () => [],
}

const emptyEvents: TimetableEvents = {
  once: [],
  series: { events: [], marks: [] },
  tasksOf: emptyTasks.tasksOf,
}

const emptyHidden: HiddenClasses = {
  names: [],
  classes: [],
  gone: [],
}

function Harness() {
  const dialogs = useWorkspaceDialogs()
  const selection = useEventSelection(emptyEvents, () => {})
  const subjects = useWorkspaceSubjects([])
  const taskEditing = useTaskEditing()

  return (
    <>
      <div>Timetable stays visible</div>
      <button type="button" onClick={() => dialogs.openAddDialog("school")}>
        Open add calendar
      </button>
      <WorkspaceDialogs
        dialogs={dialogs}
        selection={selection}
        subjects={subjects}
        distinctSubjects={[]}
        hidden={emptyHidden}
        events={emptyEvents}
        tasks={emptyTasks}
        taskEvents={[]}
        taskEditing={taskEditing}
        now={new Date("2026-10-14T08:00:00Z")}
        showCalendarNames={false}
        onAdded={vi.fn()}
        onNewEvent={vi.fn()}
        onHidden={vi.fn()}
      />
    </>
  )
}

afterEach(() => {
  onlineManager.setOnline(true)
  vi.restoreAllMocks()
})

describe("WorkspaceDialogs lazy chunk recovery", () => {
  it("contains AddCalendarDialog chunk failures without crashing the workspace and recovers on retry", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    })
    let online = false
    const loadSpy = vi
      .spyOn(ADD_CALENDAR_DIALOG, "load")
      .mockImplementation(() => {
        if (!online) {
          return Promise.reject(
            new Error("Failed to fetch dynamically imported module"),
          )
        }
        return Promise.resolve({
          AddCalendarDialog: ({ open }) =>
            open ? <div role="dialog">Add calendar loaded</div> : null,
        } as Awaited<ReturnType<typeof ADD_CALENDAR_DIALOG.load>>)
      })

    const user = userEvent.setup()

    renderWithProviders(
      <ErrorBoundary fallback={<div>Workspace crashed</div>}>
        <Harness />
      </ErrorBoundary>,
      { queryClient },
    )

    await user.click(screen.getByRole("button", { name: "Open add calendar" }))

    // Localized retry button appears while the workspace around it stays alive.
    const retry = await screen.findByRole("button", { name: "Réessayer" })
    expect(screen.getByText("Timetable stays visible")).toBeInTheDocument()
    expect(screen.queryByText("Workspace crashed")).not.toBeInTheDocument()
    // Retried 3 times (4 total attempts) before surfacing the localized fallback.
    expect(loadSpy).toHaveBeenCalledTimes(4)

    // Back online: clicking Retry downloads the chunk cleanly.
    online = true
    await user.click(retry)

    await waitFor(() =>
      expect(screen.getByText("Add calendar loaded")).toBeInTheDocument(),
    )
    expect(screen.getByText("Timetable stays visible")).toBeInTheDocument()
    expect(screen.queryByText("Workspace crashed")).not.toBeInTheDocument()
  })

  it("shows the localized retry sheet immediately when genuinely offline without pausing in Suspense", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    onlineManager.setOnline(false)
    let online = false
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online)

    const loadSpy = vi
      .spyOn(ADD_CALENDAR_DIALOG, "load")
      .mockImplementation(() => {
        if (!online) {
          return Promise.reject(
            new Error("Failed to fetch dynamically imported module"),
          )
        }
        return Promise.resolve({
          AddCalendarDialog: ({ open }) =>
            open ? <div role="dialog">Add calendar loaded</div> : null,
        } as Awaited<ReturnType<typeof ADD_CALENDAR_DIALOG.load>>)
      })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    })
    const user = userEvent.setup()

    renderWithProviders(
      <ErrorBoundary fallback={<div>Workspace crashed</div>}>
        <Harness />
      </ErrorBoundary>,
      { queryClient },
    )

    await user.click(screen.getByRole("button", { name: "Open add calendar" }))

    // Surfaces immediately on the first failed attempt instead of pausing while offline.
    const retry = await screen.findByRole("button", { name: "Réessayer" })
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Timetable stays visible")).toBeInTheDocument()
    expect(screen.queryByText("Workspace crashed")).not.toBeInTheDocument()

    // Reconnect and retry: chunk loads cleanly.
    online = true
    onlineManager.setOnline(true)
    await user.click(retry)

    await waitFor(() =>
      expect(screen.getByText("Add calendar loaded")).toBeInTheDocument(),
    )
  })
})
