import { fireEvent, render, screen } from "@testing-library/react-native"
import { router } from "expo-router"
import { Alert } from "react-native"

import { haptics } from "@/design"
import type {
  CalendarEvent,
  TimedCalendarEventV1,
} from "@/features/calendar/data"
import { useHideActions } from "@/features/hidden-events/data"
import { useDeleteEvent } from "@/features/personal-events"
import { usePlatform } from "@/test-support/platform"

import { agendaKeyExtractor, AgendaList } from "./agenda-list"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("@/design/haptics", () => ({
  haptics: {
    selection: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  },
}))
jest.mock("@/features/hidden-events/data", () => ({
  useHideActions: jest.fn(),
}))
jest.mock("@/features/personal-events", () => ({
  useDeleteEvent: jest.fn(),
}))

const ZONE = "Europe/Paris"
const hideByUid = jest.fn(() => true)
const remove = jest.fn(async () => true)

function event(
  id: string,
  source: "synced" | "personal",
  overrides: Partial<TimedCalendarEventV1> = {},
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    identity: { source, uid: id },
    id,
    title: `Event ${id}`,
    color: "#1E88E5",
    startsAt: new Date("2026-06-16T07:00:00Z"),
    endsAt: new Date("2026-06-16T08:00:00Z"),
    location: undefined,
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: source === "synced" ? "calendar-1" : undefined,
    ...overrides,
  } as CalendarEvent
}

async function renderAgenda(events: CalendarEvent[]) {
  const onPressEvent = jest.fn()
  const onShowLater = jest.fn()
  const view = await render(
    <AgendaList
      events={events}
      window={{ fromDay: "2026-06-09", toDay: "2026-07-31" }}
      focusKey="2026-06-16"
      todayKey="2026-06-16"
      now={new Date("2026-06-16T06:00:00Z")}
      checklistProgress={new Map()}
      locale="en"
      displayZone={ZONE}
      onPressEvent={onPressEvent}
      onShowEarlier={jest.fn()}
      onShowLater={onShowLater}
    />,
  )
  return { onPressEvent, onShowLater, view }
}

/** Long-press opens the row's menu (the Android path; iOS is a native context menu). */
async function openRowMenu(id: string) {
  await fireEvent(screen.getByTestId(`agenda-event-${id}`), "longPress")
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useHideActions).mockReturnValue({
    hideByUid,
    hideByName: jest.fn(),
    unhideUid: jest.fn(),
    unhideName: jest.fn(),
    failed: false,
  } as never)
  jest.mocked(useDeleteEvent).mockReturnValue({ remove, failed: false })
})

describe("AgendaList", () => {
  it("opens an event with a selection haptic", async () => {
    const { onPressEvent } = await renderAgenda([event("a", "synced")])
    await fireEvent.press(screen.getByTestId("agenda-event-a"))
    expect(onPressEvent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a" }),
    )
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("loads more days once per window end as the list scrolls to it", async () => {
    const { onShowLater } = await renderAgenda([event("a", "synced")])
    const list = screen.getByTestId("agenda-section-list")
    await fireEvent(list, "endReached")
    await fireEvent(list, "endReached")
    expect(onShowLater).toHaveBeenCalledTimes(1)
    // The footer stays as the explicit, accessible trigger.
    await fireEvent.press(screen.getByTestId("agenda-show-later"))
    expect(onShowLater).toHaveBeenCalledTimes(2)
  })
})

// Android opens the anchored menu from the surface's long press; iOS wraps the
// row in a native context menu the mock cannot long-press.
describe("AgendaList row menu on android", () => {
  usePlatform("android")

  it("offers Open and Hide for a synced event and hides it", async () => {
    await renderAgenda([event("s", "synced")])
    await openRowMenu("s")
    expect(screen.getByTestId("menu-action-open")).toBeOnTheScreen()
    expect(screen.queryByTestId("menu-action-edit")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(hideByUid).toHaveBeenCalledWith("s")
    expect(haptics.success).toHaveBeenCalledTimes(1)
  })

  it("offers Edit and a confirmed Delete for a personal event", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
    await renderAgenda([event("p", "personal")])
    await openRowMenu("p")
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(router.push).toHaveBeenCalledWith("/personal-event-form?uid=p")

    await openRowMenu("p")
    await fireEvent.press(screen.getByTestId("menu-action-delete"))
    expect(remove).not.toHaveBeenCalled()
    const buttons = alert.mock.calls[0]?.[2] ?? []
    await buttons.find((button) => button.style === "destructive")?.onPress?.()
    expect(remove).toHaveBeenCalledWith("p")
    expect(haptics.success).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })

  it("exposes the row's menu commands as accessibility actions", async () => {
    await renderAgenda([event("s", "synced")])
    const row = screen.getByTestId("agenda-event-s")
    expect(row.props.accessibilityActions).toEqual([
      { name: "hide", label: "Hide this occurrence" },
    ])
    await fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: "hide" },
    })
    expect(hideByUid).toHaveBeenCalledWith("s")
  })

  it("exposes a personal row's Edit and Delete, including the inline section", async () => {
    await renderAgenda([event("p", "personal")])
    expect(
      screen.getByTestId("agenda-event-p").props.accessibilityActions,
    ).toEqual([
      { name: "edit", label: "Edit" },
      { name: "delete", label: "Delete event" },
    ])
  })

  it("extracts keys for both event rows and VirtualizedSectionList section header tokens", () => {
    expect(agendaKeyExtractor(event("s", "synced"), 0)).toBe("synced:s")
    expect(
      agendaKeyExtractor(
        {
          key: "2026-06-16",
          day: new Date("2026-06-16T00:00:00Z"),
          isToday: true,
          monthLabel: "June 2026",
          data: [],
        },
        0,
      ),
    ).toBe("2026-06-16")
  })
})
