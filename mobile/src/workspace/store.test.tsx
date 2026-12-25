import { act, renderHook } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { Dimensions } from "react-native"

import {
  useWorkspaceActions,
  useWorkspaceLayout,
  useWorkspaceNavigation,
  useWorkspaceState,
  WorkspaceProvider,
} from "@/workspace"

const mockPush = jest.fn()
const mockNavigate = jest.fn()

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    navigate: (...args: unknown[]) => mockNavigate(...args),
  },
}))

function wrapper({ children }: { children: ReactNode }) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>
}

function setWindow(width: number, height: number) {
  Dimensions.set({
    window: { width, height, scale: 2, fontScale: 1 },
    screen: { width, height, scale: 2, fontScale: 1 },
  })
}

describe("WorkspaceProvider & useWorkspaceNavigation", () => {
  beforeEach(() => {
    mockPush.mockReset()
    mockNavigate.mockReset()
  })

  it("pushes routes in compact width while preserving selectedEventUid for continuity", async () => {
    setWindow(393, 852)

    const { result } = await renderHook(
      () => ({
        state: useWorkspaceState(),
        layout: useWorkspaceLayout(),
        nav: useWorkspaceNavigation(),
      }),
      { wrapper },
    )

    expect(result.current.layout.usesSplitView).toBe(false)

    await act(async () => {
      result.current.nav.openEvent({ uid: "evt/123" }, { dayKey: "2027-01-14" })
    })

    expect(mockPush).toHaveBeenCalledWith("/event-details/evt%2F123")
    expect(result.current.state.selectedEventUid).toBe("evt/123")
    expect(result.current.state.focusedDayKey).toBe("2027-01-14")
    expect(result.current.state.companion).toBe("none")
  })

  it("opens the inspector companion in-place on tablet width instead of pushing", async () => {
    setWindow(1180, 820)

    const { result } = await renderHook(
      () => ({
        state: useWorkspaceState(),
        layout: useWorkspaceLayout(),
        actions: useWorkspaceActions(),
        nav: useWorkspaceNavigation(),
      }),
      { wrapper },
    )

    expect(result.current.layout.usesSplitView).toBe(true)

    await act(async () => {
      result.current.nav.openEvent({ uid: "evt-42" }, { dayKey: "2027-01-15" })
    })

    expect(mockPush).not.toHaveBeenCalled()
    expect(result.current.state.selectedEventUid).toBe("evt-42")
    expect(result.current.state.companion).toBe("inspector")
    expect(result.current.layout.companionVisible).toBe(true)

    await act(async () => {
      result.current.nav.openTasks({ asCompanion: true })
    })
    expect(result.current.state.companion).toBe("tasks")

    await act(async () => {
      result.current.nav.openSubjects()
    })
    expect(result.current.state.activeSection).toBe("subjects")

    await act(async () => {
      result.current.actions.setChecklistDraft("evt-42", "Bring lab coat")
    })
    expect(result.current.state.checklistDrafts["evt-42"]).toBe(
      "Bring lab coat",
    )

    await act(async () => {
      result.current.actions.closeCompanion()
    })
    expect(result.current.state.companion).toBe("none")
  })
})
