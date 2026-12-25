import { fireEvent, render } from "@testing-library/react-native"
import { Dimensions, Platform } from "react-native"

import { AdaptiveWorkspaceShell } from "@/components/workspace/adaptive-workspace-shell"
import { WorkspaceProvider } from "@/workspace"

jest.mock("@/components/app-tabs", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    __esModule: true,
    default: () => <MockView testID="mock-app-tabs" />,
  }
})
jest.mock("@/features/home", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    HomeView: () => <MockView testID="mock-home-view" />,
  }
})
jest.mock("@/features/calendar", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    CalendarView: ({
      paneTrailingActions,
    }: {
      paneTrailingActions?: readonly { testID: string; onPress: () => void }[]
    }) => (
      <MockView testID="mock-calendar-view">
        {paneTrailingActions?.map((action) => (
          <MockView
            key={action.testID}
            testID={action.testID}
            onTouchEnd={action.onPress}
          />
        ))}
      </MockView>
    ),
    EventDetailsView: ({ uid }: { uid?: string }) => (
      <MockView testID={`mock-event-details-${uid ?? "empty"}`} />
    ),
  }
})
jest.mock("@/features/tasks-hub", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    TasksHubView: () => <MockView testID="mock-tasks-view" />,
    useTasksHub: () => ({
      summary: { open: 3, overdue: 1, today: 1, nextExam: undefined },
      exams: [{ event: { id: "ex-1" } }],
    }),
  }
})
jest.mock("@/features/activity", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    ActivityView: () => <MockView testID="mock-activity-view" />,
    formatUnreadBadge: (count: number) => (count > 0 ? String(count) : null),
    useActivityState: () => ({ unreadCount: 2 }),
  }
})
jest.mock("@/features/subject-customization", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    SubjectsView: () => <MockView testID="mock-subjects-view" />,
  }
})
jest.mock("@/features/search", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    SearchView: () => <MockView testID="mock-search-view" />,
  }
})
jest.mock("@/features/settings", () => {
  const { View: MockView } = jest.requireActual("react-native")
  return {
    SettingsScreen: () => <MockView testID="mock-settings-view" />,
    SettingsView: () => <MockView testID="mock-settings-view" />,
  }
})
jest.mock("@/features/calendar-sources", () => ({
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/effective-name",
  ),
  useUserCalendars: () => [
    { id: "cal-1", name: "L3 Droit", visible: true },
    { id: "cal-2", name: "", visible: true },
  ],
  useUserCalendarActions: () => ({
    setVisible: jest.fn(),
    remove: jest.fn(),
    failed: false,
  }),
}))

function setWindow(width: number, height: number) {
  Dimensions.set({
    window: { width, height, scale: 2, fontScale: 1 },
    screen: { width, height, scale: 2, fontScale: 1 },
  })
}

describe("AdaptiveWorkspaceShell", () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: originalOS })
  })

  it("renders native AppTabs on compact phone widths", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios" })
    setWindow(393, 852)

    const { getByTestId, queryByTestId } = await render(
      <WorkspaceProvider>
        <AdaptiveWorkspaceShell />
      </WorkspaceProvider>,
    )

    expect(getByTestId("mock-app-tabs")).toBeTruthy()
    expect(queryByTestId("workspace-sidebar")).toBeNull()
  })

  it("renders collapsible sidebar + composable views + swappable companion on iPad 13 landscape", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios" })
    setWindow(1366, 1024)

    const { getByLabelText, getByTestId, queryByTestId } = await render(
      <WorkspaceProvider initialSection="calendar">
        <AdaptiveWorkspaceShell />
      </WorkspaceProvider>,
    )

    expect(getByTestId("workspace-sidebar")).toBeTruthy()
    expect(getByTestId("mock-calendar-view")).toBeTruthy()
    expect(queryByTestId("workspace-companion-pane")).toBeNull()
    expect(getByLabelText("L3 Droit")).toBeTruthy()
    expect(getByLabelText("My timetable")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-nav-search"))
    expect(getByTestId("workspace-companion-pane")).toBeTruthy()
    expect(getByTestId("mock-search-view")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-companion-tab-tasks"))
    expect(getByTestId("mock-tasks-view")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-companion-tab-activity"))
    expect(getByTestId("mock-activity-view")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-companion-tab-inspector"))
    expect(getByTestId("mock-event-details-empty")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-nav-subjects"))
    expect(getByTestId("mock-subjects-view")).toBeTruthy()

    await fireEvent.press(getByTestId("workspace-companion-close"))
    expect(queryByTestId("workspace-companion-pane")).toBeNull()
  })

  it("renders top floating bar on medium iOS widths (iPad Mini / Duo Inner Portrait)", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios" })
    setWindow(626, 890)

    const { getByTestId, queryByTestId } = await render(
      <WorkspaceProvider initialSection="calendar">
        <AdaptiveWorkspaceShell />
      </WorkspaceProvider>,
    )

    expect(getByTestId("workspace-top-bar")).toBeTruthy()
    expect(queryByTestId("workspace-sidebar")).toBeNull()
    expect(getByTestId("mock-calendar-view")).toBeTruthy()
  })

  it("renders Material 3 navigation rail on Android foldables and tablets", async () => {
    Object.defineProperty(Platform, "OS", { value: "android" })
    setWindow(760, 840)

    const { getByTestId, queryByTestId } = await render(
      <WorkspaceProvider initialSection="calendar">
        <AdaptiveWorkspaceShell />
      </WorkspaceProvider>,
    )

    expect(getByTestId("workspace-nav-rail")).toBeTruthy()
    expect(queryByTestId("workspace-sidebar")).toBeNull()
    expect(queryByTestId("workspace-top-bar")).toBeNull()
  })
})
