import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import type { CalendarEventData } from "../types"
import { useEventSelection } from "./useEventSelection"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

const maths = makeEventData({ uid: "maths-1", title: "Maths" })
/** The school exports the class again, under another id and in another room. */
const changed = { ...maths, uid: "maths-9", location: "Salle 12" }

let refreshes = 0
const refresh = (...events: CalendarEventData[]) => {
  refreshes += 1
  return act(() =>
    workspaceActions.applySyncResults(
      [makeSynced("a", "A", events)],
      new Date(Date.UTC(2026, 0, 1, 0, refreshes)).toISOString(),
    ),
  )
}
const goTo = () => {}

/** The timetable, with the details that the student opens from it. */
const show = () => {
  const { result } = renderHook(() => {
    const workspace = useWorkspaceEvents()
    return {
      ...workspace,
      selection: useEventSelection(workspace.events, goTo),
    }
  })
  const selected = () => result.current.selection.selectedEvent!
  return {
    selected,
    events: () => result.current.events.once,
    withoutOwner: () =>
      result.current.tasks.withoutOwner.map(({ text }) => text),
    tasks: () =>
      result.current.tasks.tasksOf(selected()).map(({ text }) => text),
    open: (rank: number) =>
      act(() =>
        result.current.selection.openEvent(result.current.events.once[rank]!),
      ),
  }
}

beforeEach(async () => {
  await openTestWorkspace()
  await workspaceActions.addCalendar({ token: "a", name: "A" })
})

describe("the open details of a class", () => {
  it("find it like its saved tasks, once its id and room changed", async () => {
    await refresh(maths)
    const screen = show()
    screen.open(0)
    await act(() => workspaceActions.addTask(screen.selected(), "Avant"))
    await refresh(changed)
    expect(screen.tasks()).toEqual(["Avant"])

    await act(() => workspaceActions.addTask(screen.selected(), "Après"))
    expect(screen.tasks()).toEqual(["Avant", "Après"])
    expect(screen.withoutOwner()).toEqual([])

    await act(() => workspaceActions.hideClass(screen.selected(), "occurrence"))
    expect(screen.events()).toEqual([])
  })

  it("guess no class when another one had its title and time", async () => {
    const twin = { ...maths, uid: "maths-2", location: "Salle 3" }
    await refresh(maths, twin)
    const screen = show()
    screen.open(0)
    await act(() => workspaceActions.addTask(screen.selected(), "Avant"))
    await refresh({ ...changed, uid: "maths-8" })
    await act(() => workspaceActions.addTask(screen.selected(), "Après"))
    expect(screen.withoutOwner()).toEqual(["Avant", "Après"])
    expect(screen.tasks()).toEqual(["Avant", "Après"])
  })
})

describe("two classes with one id and one start", () => {
  const english = { ...maths, title: "Anglais" }

  it("are both shown, each with its own details, tasks and marks", async () => {
    await refresh(maths, english)
    const screen = show()
    expect(screen.events().map(({ title }) => title)).toEqual([
      "Anglais",
      "Maths",
    ])
    screen.open(1)
    await act(() => workspaceActions.addTask(screen.selected(), "Exercice"))
    expect(screen.selected().title).toBe("Maths")
    expect(screen.tasks()).toEqual(["Exercice"])
    screen.open(0)
    expect(screen.selected().title).toBe("Anglais")
    expect(screen.tasks()).toEqual([])

    await act(() =>
      workspaceActions.setEventExamStatus(
        screen.selected(),
        true,
        "occurrence",
      ),
    )
    expect(screen.events().map(({ type }) => type)).toEqual(["exam", "cm"])
    await act(() => workspaceActions.hideClass(screen.selected(), "occurrence"))
    expect(screen.events().map(({ title }) => title)).toEqual(["Maths"])
    expect(useWorkspaceStore.getState().classMarks).toHaveLength(1)
  })

  it("stay one when only the case of the title differs", async () => {
    await refresh(maths, { ...maths, title: "MATHS" })
    expect(show().events()).toHaveLength(1)
  })
})
