import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import type { ReactNode } from "react"
import { AppState, Share } from "react-native"

import { NativeTextEntryDialog } from "@/components/chrome"
import { usePlatform } from "@/test-support/platform"

import { DeveloperScreen } from "./developer-screen"

jest.mock("expo-router", () => {
  const { Text: MockText } = jest.requireActual("react-native")
  return {
    router: { push: jest.fn() },
    Redirect: ({ href }: { href: string }) => (
      <MockText testID="redirect">{href}</MockText>
    ),
    Stack: { Screen: (): ReactNode => null },
  }
})

// Wrapped so a test can submit a native buffer that differs from the last
// onChange snapshot, the race the screen's trimmed recheck guards against.
jest.mock("@/components/chrome", () => {
  const actual = jest.requireActual("@/components/chrome")
  return {
    ...actual,
    NativeTextEntryDialog: jest.fn(actual.NativeTextEntryDialog),
  }
})

let mockCapability: "development" | "preview" | "production" = "development"
const mockSwitch = jest.fn()
jest.mock("@/features/environment/data", () => ({
  ...jest.requireActual("@/features/environment/data"),
  getBackendEnvironmentCapability: () => mockCapability,
  useEffectiveBackendEnvironment: () => "preprod",
  switchBackendEnvironment: (...args: unknown[]) => mockSwitch(...args),
}))

let mockDevVariant = true
jest.mock("@/config/variant", () => ({
  isDevVariant: () => mockDevVariant,
}))

jest.mock("@/features/event-checklists/data", () => ({
  useTasks: () => ({
    tasks: [1, 2, 2, "notFound"].map((place) => ({ place })),
  }),
}))

let mockRecords = true
const mockFirstSteps = [
  { name: "message received", at: Date.UTC(2026, 11, 26, 10, 0, 1, 250) },
  { name: "handler called", at: Date.UTC(2026, 11, 26, 10, 0, 3, 500) },
]
let mockSteps = mockFirstSteps
jest.mock("../../../../modules/background-start", () => ({
  recordsBackgroundSteps: () => mockRecords,
  recordBackgroundStep: () => undefined,
  getBackgroundSteps: () => mockSteps,
}))

let mockWatchText: string | null = null
let mockTellSteps: ((steps: string) => void)[] = []
const mockGetWatchSteps = jest.fn(() => Promise.resolve(mockWatchText))
jest.mock("../../../../modules/watch-link", () => ({
  getWatchSteps: () => mockGetWatchSteps(),
  addWatchStepsListener: (listener: (steps: string) => void) => {
    mockTellSteps.push(listener)
    return {
      remove: () => {
        mockTellSteps = mockTellSteps.filter((it) => it !== listener)
      },
    }
  },
}))

const mockPush = router.push as jest.Mock

const developerIds = [
  "developer-section-tools",
  "settings-environment",
  "developer-dev-import",
  "developer-gallery",
  "developer-section-tasks",
  "developer-section-background",
]

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID))
  })
}

async function type(value: string) {
  await act(async () => {
    fireEvent.changeText(
      screen.getByTestId("developer-dev-import-input"),
      value,
    )
  })
}

beforeEach(() => {
  mockCapability = "development"
  mockDevVariant = true
  mockRecords = true
  mockSteps = mockFirstSteps
  mockWatchText = null
  mockTellSteps = []
  mockGetWatchSteps.mockClear()
  mockPush.mockReset()
  mockSwitch.mockReset()
})

it("redirects to Settings in production", async () => {
  mockCapability = "production"
  await render(<DeveloperScreen />)
  expect(screen.getByTestId("redirect")).toHaveTextContent("/settings")
  for (const id of developerIds) {
    expect(screen.queryByTestId(id)).toBeNull()
  }
})

describe.each(["ios", "android"] as const)(
  "DeveloperScreen on %s",
  (platform) => {
    usePlatform(platform)

    it("groups the environment, import and gallery rows in one section", async () => {
      await render(<DeveloperScreen />)
      expect(
        screen
          .getAllByTestId(
            /^(settings-environment|developer-dev-import|developer-gallery)$/,
          )
          .map((node) => node.props.testID),
      ).toEqual([
        "settings-environment",
        "developer-dev-import",
        "developer-gallery",
      ])
      expect(screen.queryByText(/^(Backend|Test data|Design)$/)).toBeNull()
    })

    it("hides the dev import outside the development variant", async () => {
      mockCapability = "preview"
      mockDevVariant = false
      await render(<DeveloperScreen />)
      expect(screen.queryByTestId("developer-dev-import")).toBeNull()
      expect(screen.getByTestId("developer-gallery")).toBeOnTheScreen()
    })

    it("counts the tasks found by each rule, and not found", async () => {
      await render(<DeveloperScreen />)
      for (const label of ["Same class", "Personal event", "Not found"])
        expect(screen.getByText(label)).toBeTruthy()
      // SwiftUI rows speak their value, Compose rows show it as a text.
      const rowsWith = (count: string) =>
        platform === "ios"
          ? screen
              .getAllByTestId(/^developer-tasks-/u)
              .filter(
                ({ props }) =>
                  (props.accessibilityValue as { text?: string }).text ===
                  count,
              ).length
          : screen.queryAllByText(count).length
      expect([rowsWith("0"), rowsWith("1"), rowsWith("2")]).toEqual([4, 2, 1])
    })

    it("lists the background steps, newest first, and exports them all", async () => {
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      await render(<DeveloperScreen />)
      expect(screen.getByTestId("developer-background-step-0")).toBeTruthy()
      expect(
        screen
          .getAllByText(/^(message received|handler called)$/u)
          .map((node) => node.props.children),
      ).toEqual(["handler called", "message received"])
      await press("developer-background-export")
      expect(share).toHaveBeenCalledWith({
        message:
          "2026-12-26T10:00:01.250Z message received\n2026-12-26T10:00:03.500Z handler called",
      })
      share.mockRestore()
    })

    it("shows and exports the steps of a message that came after it opened", async () => {
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      const listen = jest.mocked(AppState.addEventListener).mockClear()
      await render(<DeveloperScreen />)
      mockSteps = [
        ...mockFirstSteps,
        { name: "a later step", at: Date.UTC(2026, 11, 26, 11) },
      ]

      await press("developer-background-export")
      expect(share.mock.lastCall![0]).toEqual({
        message: expect.stringContaining("11:00:00.000Z a later step"),
      })

      expect(screen.queryByText("a later step")).toBeNull()
      await act(async () => {
        for (const [, onChange] of listen.mock.calls) onChange("active")
      })
      expect(screen.getByText("a later step")).toBeTruthy()
      share.mockRestore()
    })

    describe("with the steps of a watch", () => {
      const REVISION = Date.UTC(2026, 11, 26, 10, 0, 5)
      const second = (at: number) => Date.UTC(2026, 11, 26, 10, 0, 0, at * 1000)
      const STORED = {
        name: "document stored",
        at: second(6.4),
        revision: REVISION,
      }
      // Two sizes of the widget, in the same millisecond.
      const PREPARED = {
        name: "face prepared",
        at: second(7.1),
        revision: REVISION,
      }
      const shownNames = () =>
        screen
          .getAllByText(/^(message|handler|watch)/u)
          .map((node) => node.props.children)

      beforeEach(() => {
        mockSteps = [
          ...mockFirstSteps,
          {
            name: `watch document ${REVISION} sent context face, 812 bytes`,
            at: second(5.2),
          },
          { name: "message finished", at: second(8) },
        ]
        mockWatchText = JSON.stringify([STORED])
      })

      it("follows one change from the message to the face, in one export", async () => {
        const share = jest.spyOn(Share, "share").mockResolvedValue({
          action: "sharedAction",
          activityType: undefined,
        })
        await render(<DeveloperScreen />)
        // They came after the page opened: the export reads them again.
        mockWatchText = JSON.stringify([STORED, PREPARED, PREPARED])
        await press("developer-background-export")
        expect(share.mock.lastCall![0]).toEqual({
          message: [
            "2026-12-26T10:00:01.250Z message received",
            "2026-12-26T10:00:03.500Z handler called",
            "2026-12-26T10:00:05.200Z watch document 1798279205000 sent context face, 812 bytes",
            "2026-12-26T10:00:06.400Z watch: document stored 1798279205000",
            "2026-12-26T10:00:07.100Z watch: face prepared 1798279205000",
            "2026-12-26T10:00:08.000Z message finished",
          ].join("\n"),
        })
        share.mockRestore()
      })

      it("shows them at the opening, when they arrive, and when the app comes back", async () => {
        const errors = jest.spyOn(console, "error")
        const listen = jest.mocked(AppState.addEventListener).mockClear()
        const view = await render(<DeveloperScreen />)
        const stored = `watch: document stored ${REVISION}`
        const prepared = `watch: face prepared ${REVISION}`
        expect(shownNames().slice(0, 2)).toEqual(["message finished", stored])

        await act(async () => {
          for (const tell of mockTellSteps)
            tell(JSON.stringify([STORED, PREPARED, PREPARED]))
        })
        expect(shownNames().slice(0, 3)).toEqual([
          "message finished",
          prepared,
          stored,
        ])

        mockWatchText = JSON.stringify([{ name: "back", at: second(9) }])
        await act(async () => {
          for (const [, onChange] of listen.mock.calls) onChange("active")
        })
        expect(shownNames()[0]).toBe("watch: back")
        await view.unmount()
        expect(mockTellSteps).toEqual([])
        // No two rows have the same key.
        expect(errors).not.toHaveBeenCalled()
        errors.mockRestore()
      })
    })

    it("shows no background steps in a build that does not record them", async () => {
      mockRecords = false
      await render(<DeveloperScreen />)
      expect(screen.queryByTestId("developer-section-background")).toBeNull()
      expect(mockGetWatchSteps).not.toHaveBeenCalled()
    })

    it("opens the component gallery", async () => {
      await render(<DeveloperScreen />)
      await press("developer-gallery")
      expect(mockPush).toHaveBeenCalledWith("/developer/gallery")
    })

    it("imports a trimmed token and closes the dialog", async () => {
      await render(<DeveloperScreen />)
      expect(screen.queryByTestId("developer-dev-import-dialog")).toBeNull()
      await press("developer-dev-import")
      expect(screen.getByTestId("developer-dev-import-dialog")).toBeTruthy()
      const input = screen.getByTestId("developer-dev-import-input")
      expect(input.props.autoCapitalize).toBe("none")
      expect(input.props.autoCorrect).toBe(false)
      await type("  abc123 ")
      await press("developer-dev-import-submit")
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/dev-import",
        params: { token: "abc123" },
      })
      expect(screen.queryByTestId("developer-dev-import-dialog")).toBeNull()
    })

    it("keeps submit disabled for a blank token", async () => {
      await render(<DeveloperScreen />)
      await press("developer-dev-import")
      await type("   ")
      expect(
        screen.getByTestId("developer-dev-import-submit").props
          .accessibilityState.disabled,
      ).toBe(true)
      await press("developer-dev-import-submit")
      expect(mockPush).not.toHaveBeenCalled()
      expect(screen.getByTestId("developer-dev-import-dialog")).toBeTruthy()
    })

    it("rechecks the native buffer on submit", async () => {
      await render(<DeveloperScreen />)
      await press("developer-dev-import")
      await type("abc123")
      const [props] = jest.mocked(NativeTextEntryDialog).mock.lastCall!
      await act(async () => {
        props.onSubmit("  ")
      })
      expect(mockPush).not.toHaveBeenCalled()
      expect(screen.getByTestId("developer-dev-import-dialog")).toBeTruthy()
    })

    it("closes on cancel without importing", async () => {
      await render(<DeveloperScreen />)
      await press("developer-dev-import")
      await press("developer-dev-import-cancel")
      expect(screen.queryByTestId("developer-dev-import-dialog")).toBeNull()
      expect(mockPush).not.toHaveBeenCalled()
    })
  },
)

describe("DeveloperScreen environment selector on Android", () => {
  usePlatform("android")

  it("keeps the row in the list and opens the dialog outside the host", async () => {
    await render(<DeveloperScreen />)
    const list = screen.getByTestId("compose-lazy-column-scroll-owner")
    expect(within(list).getByTestId("settings-environment")).toBeOnTheScreen()

    await press("settings-environment")

    expect(screen.getByTestId("settings-environment-dialog")).toBeOnTheScreen()
    expect(within(list).queryByTestId("settings-environment-dialog")).toBeNull()
    await press("settings-environment-dialog-cancel")
    expect(screen.queryByTestId("settings-environment-dialog")).toBeNull()
    expect(mockSwitch).not.toHaveBeenCalled()
  })
})
