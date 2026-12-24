import { beforeEach, describe, expect, it } from "vitest"
import { countTasksLeftBy } from "../business/tasks"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import type { CalendarEventData } from "../types"
import { useWorkspaceStore, workspaceActions } from "./calendarStore"

// What the question "remove this calendar?" counts: the tasks that lose their
// class with it.

const maths = makeEventData({ uid: "maths", title: "Maths" })
const algo = makeEventData({ uid: "algo", title: "Algo" })

const refresh = (token: string, minute: number, events: CalendarEventData[]) =>
  workspaceActions.applySyncResults(
    [makeSynced(token, token, events)],
    new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  )
const add = (event: CalendarEventData, text: string) =>
  workspaceActions.addTask({ ...event, calendarId: "none" }, text)
const leftBy = (name: string) => {
  const { calendars, eventCache, personalEvents, tasks } =
    useWorkspaceStore.getState()
  const { id } = calendars.find((calendar) => calendar.token === name)!
  return countTasksLeftBy(id, tasks, calendars, eventCache, personalEvents)
}

beforeEach(async () => {
  await openTestWorkspace()
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await workspaceActions.addCalendar({ token: "b", name: "B" })
})

describe("the tasks left without a class by the removal of a calendar", () => {
  it("are counted apart from a task that finds a class with it", async () => {
    await refresh("a", 1, [maths, algo])
    await add(maths, "Réviser")
    await add(algo, "Lire")
    // The class leaves the calendar, and is in the other one with another id.
    // It is searched there only once its own calendar is gone.
    await refresh("a", 2, [algo])
    await refresh("b", 3, [{ ...maths, uid: "maths-of-b" }])

    expect(leftBy("a")).toBe(1)
    expect(leftBy("b")).toBe(0)
  })

  it("do not hold one that had none before", async () => {
    await refresh("a", 1, [maths, algo])
    await add(maths, "Réviser")
    await add(algo, "Lire")
    await refresh("a", 2, [algo])
    await refresh("b", 3, [])

    expect(leftBy("a")).toBe(1)
    expect(leftBy("b")).toBe(0)
  })
})
