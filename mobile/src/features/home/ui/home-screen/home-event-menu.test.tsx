import { fireEvent, render, screen } from "@testing-library/react-native"
import { Pressable, Text } from "react-native"

import type { CalendarEvent } from "@/features/calendar/data"
import { usePlatform } from "@/test-support/platform"

import {
  HomeEventMenu,
  type HomeEventCommands,
  useHomeEventMenuTrigger,
} from "./home-event-menu"

const sampleEvent: CalendarEvent = {
  version: 1,
  identity: { source: "synced", uid: "ev-1" },
  id: "ev-1",
  title: "Algorithms",
  color: "#1E88E5",
  location: "Room A1",
  description: undefined,
  teachers: [],
  tags: [],
  canceled: false,
  userCalendarId: "cal-1",
  kind: "timed",
  allDay: false,
  startsAt: new Date("2026-06-16T08:00:00Z"),
  endsAt: new Date("2026-06-16T10:00:00Z"),
}

function Harness({ commands }: { commands: HomeEventCommands }) {
  const { menuRef, onLongPress, androidMenuMounted, closeAndroidMenu } =
    useHomeEventMenuTrigger()
  return (
    <HomeEventMenu
      event={sampleEvent}
      commands={commands}
      menuRef={menuRef}
      androidMenuMounted={androidMenuMounted}
      onCloseAndroidMenu={closeAndroidMenu}
      testID="home-menu-ev-1"
    >
      <Pressable
        accessibilityRole="button"
        testID="row"
        onLongPress={onLongPress}
      >
        <Text>Algorithms</Text>
      </Pressable>
    </HomeEventMenu>
  )
}

describe("HomeEventMenu on Android", () => {
  usePlatform("android")

  it("mounts no native menu until long-pressed and unmounts it after an action", async () => {
    const commands: HomeEventCommands = {
      open: jest.fn(),
      edit: jest.fn(),
      share: jest.fn(),
      hide: jest.fn(),
    }
    await render(<Harness commands={commands} />)

    expect(screen.queryByTestId("menu-action-hide")).toBeNull()

    await fireEvent(screen.getByTestId("row"), "longPress")
    expect(screen.getByTestId("menu-action-hide")).toBeTruthy()

    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(commands.hide).toHaveBeenCalledWith(sampleEvent)
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
  })
})
