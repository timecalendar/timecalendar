import { act, renderHook } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { Dimensions } from "react-native"

import {
  type ContinuityWorkspaceSnapshot,
  resolveContinuityTransition,
  WorkspaceContinuityCoordinator,
} from "./continuity"
import {
  useWorkspaceActions,
  useWorkspaceLayout,
  useWorkspaceState,
  WorkspaceProvider,
} from "./store"

let mockPathname = "/"
let mockParams: { day?: string } = {}
const mockPush = jest.fn()
const mockNavigate = jest.fn()
const mockReplace = jest.fn()
const mockDismissAll = jest.fn()
const mockCanDismiss = jest.fn(() => true)

jest.mock("expo-router", () => ({
  usePathname: () => mockPathname,
  useGlobalSearchParams: () => mockParams,
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    navigate: (...args: unknown[]) => mockNavigate(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissAll: (...args: unknown[]) => mockDismissAll(...args),
    canDismiss: () => mockCanDismiss(),
  },
}))

const BASE_STATE: ContinuityWorkspaceSnapshot = {
  activeSection: "home",
  companion: "none",
  selectedEventUid: null,
  focusedDayKey: null,
}

function setWindow(width: number, height: number) {
  Dimensions.set({
    window: { width, height, scale: 2, fontScale: 1 },
    screen: { width, height, scale: 2, fontScale: 1 },
  })
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <WorkspaceContinuityCoordinator />
      {children}
    </WorkspaceProvider>
  )
}

function useWorkspaceHarness() {
  return {
    state: useWorkspaceState(),
    layout: useWorkspaceLayout(),
    actions: useWorkspaceActions(),
  }
}

describe("resolveContinuityTransition", () => {
  it("returns noop when split-view state did not transition", () => {
    expect(
      resolveContinuityTransition({
        wasSplitView: false,
        isSplitView: false,
        pathname: "/event-details/evt%2F1",
        state: BASE_STATE,
      }),
    ).toEqual({ kind: "noop" })

    expect(
      resolveContinuityTransition({
        wasSplitView: true,
        isSplitView: true,
        pathname: "/",
        state: {
          ...BASE_STATE,
          activeSection: "calendar",
          companion: "inspector",
          selectedEventUid: "evt-42",
        },
      }),
    ).toEqual({ kind: "noop" })
  })

  describe("unfold (compact → splitView)", () => {
    it("decodes /event-details/<encodedUid> into calendar + inspector", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: false,
          isSplitView: true,
          pathname: "/event-details/evt%2F1",
          state: BASE_STATE,
        }),
      ).toEqual({ kind: "unfold-to-event", date: { uid: "evt/1" } })
    })

    it("keeps the day of the date that was open", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: false,
          isSplitView: true,
          pathname: "/event-details/evt%2F1",
          day: "2026-10-29",
          state: BASE_STATE,
        }),
      ).toEqual({
        kind: "unfold-to-event",
        date: { uid: "evt/1", day: "2026-10-29" },
      })
    })

    it.each(["tasks", "activity", "subjects"] as const)(
      "maps /%s to the matching workspace section",
      (section) => {
        expect(
          resolveContinuityTransition({
            wasSplitView: false,
            isSplitView: true,
            pathname: `/${section}`,
            state: BASE_STATE,
          }),
        ).toEqual({ kind: "unfold-to-section", section })
      },
    )

    it("maps /search to the search companion", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: false,
          isSplitView: true,
          pathname: "/search",
          state: BASE_STATE,
        }),
      ).toEqual({ kind: "unfold-to-companion", companion: "search" })
    })

    it.each([
      "/",
      "/(tabs)",
      "/calendar",
      "/settings",
      "/personal-event-form",
      "/onboarding/school",
    ])("returns noop on %s without dismissing modals or tabs", (pathname) => {
      expect(
        resolveContinuityTransition({
          wasSplitView: false,
          isSplitView: true,
          pathname,
          state: BASE_STATE,
        }),
      ).toEqual({ kind: "noop" })
    })
  })

  describe("fold (splitView → compact)", () => {
    it("prioritizes open event inspector over active section", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/",
          state: {
            ...BASE_STATE,
            activeSection: "tasks",
            companion: "inspector",
            selectedEventUid: "evt/42",
          },
        }),
      ).toEqual({ kind: "fold-push", href: "/event-details/evt%2F42" })
    })

    it("falls through when inspector is active without a selected event", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/",
          state: {
            ...BASE_STATE,
            activeSection: "tasks",
            companion: "inspector",
            selectedEventUid: null,
          },
        }),
      ).toEqual({ kind: "fold-push", href: "/tasks" })
    })

    it("prioritizes search companion over active section", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/calendar",
          state: {
            ...BASE_STATE,
            activeSection: "tasks",
            companion: "search",
          },
        }),
      ).toEqual({ kind: "fold-push", href: "/search" })
    })

    it.each(["tasks", "activity", "subjects"] as const)(
      "pushes /%s when that section is active",
      (section) => {
        expect(
          resolveContinuityTransition({
            wasSplitView: true,
            isSplitView: false,
            pathname: "/(tabs)",
            state: {
              ...BASE_STATE,
              activeSection: section,
            },
          }),
        ).toEqual({ kind: "fold-push", href: `/${section}` })
      },
    )

    it("navigates to /(tabs)/calendar with focusDate when focusedDayKey is set", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/",
          state: {
            ...BASE_STATE,
            activeSection: "calendar",
            focusedDayKey: "2027-01-15",
          },
        }),
      ).toEqual({
        kind: "fold-navigate",
        href: {
          pathname: "/(tabs)/calendar",
          params: { focusDate: "2027-01-15" },
        },
      })
    })

    it("navigates to /(tabs)/calendar without params when focusedDayKey is null", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/settings",
          state: {
            ...BASE_STATE,
            activeSection: "calendar",
            focusedDayKey: null,
          },
        }),
      ).toEqual({ kind: "fold-navigate", href: "/(tabs)/calendar" })
    })

    it("navigates to /(tabs)/settings when settings is active", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/",
          state: {
            ...BASE_STATE,
            activeSection: "settings",
          },
        }),
      ).toEqual({ kind: "fold-navigate", href: "/(tabs)/settings" })
    })

    it("returns noop when home is active with no companion", () => {
      expect(
        resolveContinuityTransition({
          wasSplitView: true,
          isSplitView: false,
          pathname: "/",
          state: BASE_STATE,
        }),
      ).toEqual({ kind: "noop" })
    })

    it.each(["/personal-event-form", "/onboarding/school", "/task-add"])(
      "never hijacks non-tab route %s on fold",
      (pathname) => {
        expect(
          resolveContinuityTransition({
            wasSplitView: true,
            isSplitView: false,
            pathname,
            state: {
              ...BASE_STATE,
              activeSection: "calendar",
              companion: "inspector",
              selectedEventUid: "evt-42",
            },
          }),
        ).toEqual({ kind: "noop" })
      },
    )
  })
})

describe("WorkspaceContinuityCoordinator", () => {
  beforeEach(() => {
    mockPathname = "/"
    mockPush.mockReset()
    mockNavigate.mockReset()
    mockReplace.mockReset()
    mockDismissAll.mockReset()
    mockCanDismiss.mockReset()
    mockCanDismiss.mockReturnValue(true)
  })

  it("is a no-op on initial mount at compact width", async () => {
    setWindow(393, 852)
    mockPathname = "/event-details/evt%2F1"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    expect(result.current.layout.usesSplitView).toBe(false)
    expect(result.current.state.selectedEventUid).toBeNull()
    expect(result.current.state.companion).toBe("none")
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("is a no-op on initial mount at split-view width", async () => {
    setWindow(1180, 820)
    mockPathname = "/"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    expect(result.current.layout.usesSplitView).toBe(true)
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockDismissAll).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("unfolds from /event-details/evt%2F1 into Calendar + Inspector(evt/1) and dismisses the stack", async () => {
    setWindow(393, 852)
    mockPathname = "/event-details/evt%2F1"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      setWindow(1180, 820)
    })

    expect(result.current.layout.usesSplitView).toBe(true)
    expect(result.current.state.activeSection).toBe("calendar")
    expect(result.current.state.selectedEventUid).toBe("evt/1")
    expect(result.current.state.companion).toBe("inspector")
    expect(mockDismissAll).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("falls back to router.replace('/(tabs)') when stack cannot dismiss on unfold", async () => {
    setWindow(393, 852)
    mockPathname = "/event-details/evt%2F1"
    mockCanDismiss.mockReturnValue(false)

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      setWindow(1180, 820)
    })

    expect(result.current.state.selectedEventUid).toBe("evt/1")
    expect(result.current.state.activeSection).toBe("calendar")
    expect(mockDismissAll).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledWith("/")
  })

  it.each(["tasks", "activity", "subjects"] as const)(
    "unfolds from /%s into the matching workspace section and collapses the stack",
    async (section) => {
      setWindow(393, 852)
      mockPathname = `/${section}`

      const { result } = await renderHook(useWorkspaceHarness, { wrapper })

      await act(async () => {
        setWindow(1180, 820)
      })

      expect(result.current.state.activeSection).toBe(section)
      expect(mockDismissAll).toHaveBeenCalledTimes(1)
    },
  )

  it("unfolds from /search into the search companion while preserving searchQuery", async () => {
    setWindow(393, 852)
    mockPathname = "/search"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      result.current.actions.setSearchQuery("Linear Algebra")
    })

    await act(async () => {
      setWindow(1180, 820)
    })

    expect(result.current.state.companion).toBe("search")
    expect(result.current.state.searchQuery).toBe("Linear Algebra")
    expect(mockDismissAll).toHaveBeenCalledTimes(1)
  })

  it.each(["/personal-event-form", "/onboarding/school"])(
    "does not dismiss %s when unfolding",
    async (pathname) => {
      setWindow(393, 852)
      mockPathname = pathname

      const { result } = await renderHook(useWorkspaceHarness, { wrapper })

      await act(async () => {
        setWindow(1180, 820)
      })

      expect(result.current.layout.usesSplitView).toBe(true)
      expect(result.current.state.activeSection).toBe("home")
      expect(result.current.state.companion).toBe("none")
      expect(mockDismissAll).not.toHaveBeenCalled()
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    },
  )

  it("folds from Calendar + Inspector(evt-42) and pushes /event-details/evt-42", async () => {
    setWindow(1180, 820)
    mockPathname = "/"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      result.current.actions.setActiveSection("calendar")
      result.current.actions.selectEvent(
        { uid: "evt-42" },
        { openInspector: true },
      )
    })

    await act(async () => {
      setWindow(393, 852)
    })

    expect(result.current.layout.usesSplitView).toBe(false)
    expect(mockPush).toHaveBeenCalledWith("/event-details/evt-42")
  })

  it("keeps the date of an event that repeats, folded and unfolded", async () => {
    setWindow(393, 852)
    mockPathname = "/event-details/basket"
    mockParams = { day: "2026-10-29" }
    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      setWindow(1180, 820)
    })
    expect(result.current.state.selectedEventUid).toBe("basket")
    expect(result.current.state.selectedEventDay).toBe("2026-10-29")

    mockPathname = "/"
    mockParams = {}
    await act(async () => {
      setWindow(393, 852)
    })
    expect(mockPush).toHaveBeenCalledWith(
      "/event-details/basket?day=2026-10-29",
    )
  })

  it("folds from search companion and pushes /search", async () => {
    setWindow(1180, 820)
    mockPathname = "/"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      result.current.actions.setCompanion("search")
    })

    await act(async () => {
      setWindow(393, 852)
    })

    expect(mockPush).toHaveBeenCalledWith("/search")
  })

  it.each([
    ["tasks", "/tasks"],
    ["activity", "/activity"],
    ["subjects", "/subjects"],
  ] as const)(
    "folds from %s section and pushes %s",
    async (section, expectedHref) => {
      setWindow(1180, 820)
      mockPathname = "/(tabs)"

      const { result } = await renderHook(useWorkspaceHarness, { wrapper })

      await act(async () => {
        result.current.actions.setActiveSection(section)
      })

      await act(async () => {
        setWindow(393, 852)
      })

      expect(mockPush).toHaveBeenCalledWith(expectedHref)
    },
  )

  it("folds from calendar section with focusedDayKey and navigates to /(tabs)/calendar", async () => {
    setWindow(1180, 820)
    mockPathname = "/"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      result.current.actions.setActiveSection("calendar")
      result.current.actions.focusCalendarDay("2027-02-10")
    })

    await act(async () => {
      setWindow(393, 852)
    })

    expect(mockNavigate).toHaveBeenCalledWith({
      pathname: "/(tabs)/calendar",
      params: { focusDate: "2027-02-10" },
    })
  })

  it("folds from settings section and navigates to /(tabs)/settings", async () => {
    setWindow(1180, 820)
    mockPathname = "/"

    const { result } = await renderHook(useWorkspaceHarness, { wrapper })

    await act(async () => {
      result.current.actions.setActiveSection("settings")
    })

    await act(async () => {
      setWindow(393, 852)
    })

    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/settings")
  })

  it.each(["/personal-event-form", "/onboarding/school"])(
    "does not hijack %s when folding",
    async (pathname) => {
      setWindow(1180, 820)
      mockPathname = pathname

      const { result } = await renderHook(useWorkspaceHarness, { wrapper })

      await act(async () => {
        result.current.actions.setActiveSection("calendar")
        result.current.actions.selectEvent(
          { uid: "evt-42" },
          { openInspector: true },
        )
      })

      await act(async () => {
        setWindow(393, 852)
      })

      expect(mockPush).not.toHaveBeenCalled()
      expect(mockNavigate).not.toHaveBeenCalled()
    },
  )
})
