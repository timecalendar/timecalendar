import { act, fireEvent, render, screen } from "@testing-library/react-native"
import * as React from "react"
import type { ComponentType } from "react"
import { StyleSheet, View } from "react-native"

import {
  dispatchWorkspaceKeyboardCommand,
  type WorkspaceKeyboardCommandHandlers,
  WorkspaceKeyboardShortcuts as DefaultWorkspaceKeyboardShortcuts,
} from "./keyboard-shortcuts"
import * as workspaceStore from "./store"
import type { CompanionKind, WorkspaceSection } from "./types"

const { WorkspaceProvider, useWorkspaceState } = workspaceStore

function createMockHandlers(): {
  readonly handlers: WorkspaceKeyboardCommandHandlers
  readonly toggleCompanion: jest.Mock
  readonly openPersonalEventForm: jest.Mock
  readonly toggleSidebar: jest.Mock
  readonly setActiveSection: jest.Mock
  readonly closeCompanion: jest.Mock
} {
  const toggleCompanion = jest.fn()
  const openPersonalEventForm = jest.fn()
  const toggleSidebar = jest.fn()
  const setActiveSection = jest.fn()
  const closeCompanion = jest.fn()
  return {
    handlers: {
      toggleCompanion,
      openPersonalEventForm,
      toggleSidebar,
      setActiveSection,
      closeCompanion,
    },
    toggleCompanion,
    openPersonalEventForm,
    toggleSidebar,
    setActiveSection,
    closeCompanion,
  }
}

function loadKeyboardShortcutsWithMocks(options: {
  readonly os: "ios" | "android"
  readonly requireOptionalNativeModule: jest.Mock
  readonly requireNativeView: jest.Mock
  readonly openPersonalEventForm?: jest.Mock
}): ComponentType {
  let Shortcuts: ComponentType | null = null
  const mockOpenPersonalEventForm = options.openPersonalEventForm ?? jest.fn()
  jest.isolateModules(() => {
    jest.doMock("react", () => React)
    jest.doMock("./store", () => workspaceStore)
    jest.doMock("./use-workspace-navigation", () => ({
      useWorkspaceNavigation: () => ({
        openPersonalEventForm: mockOpenPersonalEventForm,
      }),
    }))
    jest.doMock("react-native", () => ({
      Platform: { OS: options.os },
      StyleSheet,
    }))
    jest.doMock("expo", () => ({
      requireOptionalNativeModule: options.requireOptionalNativeModule,
      requireNativeView: options.requireNativeView,
    }))
    try {
      const shortcutsModule = jest.requireActual<
        typeof import("./keyboard-shortcuts")
      >("./keyboard-shortcuts")
      Shortcuts = shortcutsModule.WorkspaceKeyboardShortcuts
    } finally {
      jest.dontMock("expo")
      jest.dontMock("react-native")
      jest.dontMock("./use-workspace-navigation")
      jest.dontMock("./store")
      jest.dontMock("react")
    }
  })

  if (Shortcuts === null) {
    throw new Error("Failed to load isolated WorkspaceKeyboardShortcuts")
  }
  return Shortcuts
}

describe("dispatchWorkspaceKeyboardCommand", () => {
  it("dispatches search command to toggleCompanion('search')", () => {
    const mock = createMockHandlers()

    expect(dispatchWorkspaceKeyboardCommand("search", mock.handlers)).toBe(true)
    expect(mock.toggleCompanion).toHaveBeenCalledTimes(1)
    expect(mock.toggleCompanion).toHaveBeenCalledWith("search")
  })

  it("dispatches newPersonalEvent command to openPersonalEventForm", () => {
    const mock = createMockHandlers()

    expect(
      dispatchWorkspaceKeyboardCommand("newPersonalEvent", mock.handlers),
    ).toBe(true)
    expect(mock.openPersonalEventForm).toHaveBeenCalledTimes(1)
  })

  it("dispatches toggleSidebar command to toggleSidebar", () => {
    const mock = createMockHandlers()

    expect(
      dispatchWorkspaceKeyboardCommand("toggleSidebar", mock.handlers),
    ).toBe(true)
    expect(mock.toggleSidebar).toHaveBeenCalledTimes(1)
  })

  it.each<[string, WorkspaceSection]>([
    ["section:home", "home"],
    ["section:calendar", "calendar"],
    ["section:tasks", "tasks"],
    ["section:activity", "activity"],
    ["section:subjects", "subjects"],
  ])("dispatches %s to setActiveSection('%s')", (command, expectedSection) => {
    const mock = createMockHandlers()

    expect(dispatchWorkspaceKeyboardCommand(command, mock.handlers)).toBe(true)
    expect(mock.setActiveSection).toHaveBeenCalledTimes(1)
    expect(mock.setActiveSection).toHaveBeenCalledWith(expectedSection)
  })

  it("dispatches closeCompanion command to closeCompanion", () => {
    const mock = createMockHandlers()

    expect(
      dispatchWorkspaceKeyboardCommand("closeCompanion", mock.handlers),
    ).toBe(true)
    expect(mock.closeCompanion).toHaveBeenCalledTimes(1)
  })

  it("ignores unrecognized commands and returns false", () => {
    const mock = createMockHandlers()

    expect(dispatchWorkspaceKeyboardCommand("unknown", mock.handlers)).toBe(
      false,
    )
    expect(mock.toggleCompanion).not.toHaveBeenCalled()
    expect(mock.openPersonalEventForm).not.toHaveBeenCalled()
    expect(mock.toggleSidebar).not.toHaveBeenCalled()
    expect(mock.setActiveSection).not.toHaveBeenCalled()
    expect(mock.closeCompanion).not.toHaveBeenCalled()
  })
})

describe("WorkspaceKeyboardShortcuts", () => {
  it("renders null under default Jest runtime without native binaries", async () => {
    const { toJSON } = await render(
      <WorkspaceProvider>
        <DefaultWorkspaceKeyboardShortcuts />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
  })

  it("renders null gracefully when the native module is absent", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => null)
    const mockRequireNativeView = jest.fn()

    const WorkspaceKeyboardShortcuts = loadKeyboardShortcutsWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <WorkspaceKeyboardShortcuts />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireOptionalNativeModule).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
    )
    expect(mockRequireNativeView).not.toHaveBeenCalled()
  })

  it("renders null gracefully when native module lookup throws", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => {
      throw new Error("Native module unavailable")
    })
    const mockRequireNativeView = jest.fn()

    const WorkspaceKeyboardShortcuts = loadKeyboardShortcutsWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <WorkspaceKeyboardShortcuts />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireNativeView).not.toHaveBeenCalled()
  })

  it("renders null gracefully when native view lookup throws", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => ({}))
    const mockRequireNativeView = jest.fn(() => {
      throw new Error("KeyboardCommands view missing in older binary")
    })

    const WorkspaceKeyboardShortcuts = loadKeyboardShortcutsWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <WorkspaceKeyboardShortcuts />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireNativeView).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
      "KeyboardCommands",
    )
  })

  it("renders null on Android without attempting native view lookup", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => ({}))
    const mockRequireNativeView = jest.fn(() => View)

    const WorkspaceKeyboardShortcuts = loadKeyboardShortcutsWithMocks({
      os: "android",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <WorkspaceKeyboardShortcuts />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireNativeView).not.toHaveBeenCalled()
  })

  it("forwards native iOS onCommand events into WorkspaceProvider and navigation", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => ({}))
    const mockRequireNativeView = jest.fn(() => View)
    const mockOpenPersonalEventForm = jest.fn()

    const WorkspaceKeyboardShortcuts = loadKeyboardShortcutsWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
      openPersonalEventForm: mockOpenPersonalEventForm,
    })

    let latestSection: WorkspaceSection = "home"
    let latestCompanion: CompanionKind = "none"
    let latestSidebarVisible = true

    function Probe() {
      const state = useWorkspaceState()
      latestSection = state.activeSection
      latestCompanion = state.companion
      latestSidebarVisible = state.sidebarPreferredVisible
      return null
    }

    await render(
      <WorkspaceProvider initialSection="home">
        <WorkspaceKeyboardShortcuts />
        <Probe />
      </WorkspaceProvider>,
    )

    expect(mockRequireNativeView).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
      "KeyboardCommands",
    )

    const shortcutsView = screen.getByTestId("workspace-keyboard-shortcuts")
    expect(shortcutsView.props.pointerEvents).toBe("none")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "search" },
      })
    })
    expect(latestCompanion).toBe("search")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "closeCompanion" },
      })
    })
    expect(latestCompanion).toBe("none")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "toggleSidebar" },
      })
    })
    expect(latestSidebarVisible).toBe(false)

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "section:calendar" },
      })
    })
    expect(latestSection).toBe("calendar")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "section:tasks" },
      })
    })
    expect(latestSection).toBe("tasks")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "section:activity" },
      })
    })
    expect(latestSection).toBe("activity")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "section:subjects" },
      })
    })
    expect(latestSection).toBe("subjects")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "section:home" },
      })
    })
    expect(latestSection).toBe("home")

    await act(async () => {
      fireEvent(shortcutsView, "command", {
        nativeEvent: { command: "newPersonalEvent" },
      })
    })
    expect(mockOpenPersonalEventForm).toHaveBeenCalledTimes(1)

    await act(async () => {
      fireEvent(shortcutsView, "command", { nativeEvent: {} })
    })
    expect(latestSection).toBe("home")
  })
})
