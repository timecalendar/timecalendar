import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { onNewsAsked } from "../store/accountNews"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import { useEventSelection } from "./useEventSelection"
import { usePersonalEventForm } from "./usePersonalEventForm"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

// What asks the account for news: the student's own events, each time they open.

const ask = vi.fn()
let stop: () => void
beforeEach(async () => {
  ask.mockClear()
  stop = onNewsAsked(ask)
  await openTestWorkspace()
  await workspaceActions.addPersonalEvent({
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: new Date("2026-10-27T09:00:00Z"),
      endsAt: new Date("2026-10-27T09:30:00Z"),
    },
    location: null,
    description: null,
  })
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await workspaceActions.applySyncResults(
    [makeSynced("a", "A", [makeEventData({ uid: "maths", title: "Maths" })])],
    "2026-10-20T08:00:00.000Z",
  )
})
afterEach(() => stop())

const goTo = () => {}
const show = () => {
  const { result } = renderHook(() => {
    const { events } = useWorkspaceEvents()
    const selection = useEventSelection(events, goTo)
    return { events, selection, form: usePersonalEventForm() }
  })
  const eventCalled = (title: string) => {
    const found = result.current.events.once.find((one) => one.title === title)
    if (!found) throw new Error(`No event ${title}`)
    return found
  }
  return {
    eventCalled,
    openDetails: (event: WorkspaceEvent) =>
      act(() => result.current.selection.openEvent(event)),
    openForm: (event: WorkspaceEvent) =>
      act(() => result.current.form.openEdit(event)),
  }
}

it("asks at each opening of the same event, in its details and in its form", () => {
  const { eventCalled, openDetails, openForm } = show()
  const event = eventCalled("Dentiste")
  openDetails(event)
  openDetails(event)
  expect(ask).toHaveBeenCalledTimes(2)
  openForm(event)
  openForm(event)
  expect(ask).toHaveBeenCalledTimes(4)
})

it("asks nothing for a class, nor for the form of an event that is not there", () => {
  const { eventCalled, openDetails, openForm } = show()
  openDetails(eventCalled("Maths"))
  openForm(eventCalled("Maths"))
  openForm({ ...eventCalled("Dentiste"), personalId: "unknown" })
  expect(useWorkspaceStore.getState().personalEvents).toHaveLength(1)
  expect(ask).not.toHaveBeenCalled()
})
