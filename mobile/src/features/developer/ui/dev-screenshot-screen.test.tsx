import { render, waitFor } from "@testing-library/react-native"
import type { ReactNode } from "react"

import { DevScreenshotScreen } from "./dev-screenshot-screen"

let mockDevVariant = true
jest.mock("@/config/variant", () => ({
  isDevVariant: () => mockDevVariant,
}))

const mockSeed = jest.fn()
const mockReset = jest.fn()
jest.mock("@/features/developer/data", () => ({
  seedScreenshotShowcase: (...args: unknown[]) => mockSeed(...args),
  resetScreenshotShowcase: (...args: unknown[]) => mockReset(...args),
}))

let mockParams: Record<string, string | undefined> = {}
const mockRouter = {
  canDismiss: jest.fn(() => true),
  dismissTo: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => false),
  back: jest.fn(),
}
jest.mock("expo-router", () => ({
  Stack: { Screen: (): ReactNode => null },
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
}))

const mockLeaveToHome = jest.fn()
jest.mock("@/hooks/use-leave-to-home", () => ({
  useLeaveToHome: () => mockLeaveToHome(),
}))

beforeEach(() => {
  mockDevVariant = true
  mockParams = {}
  mockSeed.mockReset().mockResolvedValue(true)
  mockReset.mockReset().mockReturnValue(true)
  mockLeaveToHome.mockReset()
  mockRouter.canDismiss.mockReset().mockReturnValue(true)
  mockRouter.dismissTo.mockReset()
  mockRouter.replace.mockReset()
})

describe("DevScreenshotScreen", () => {
  it("never seeds and leaves for Home outside the dev variant", async () => {
    mockDevVariant = false
    mockParams = { locale: "en", theme: "dark", screen: "calendar" }

    await render(<DevScreenshotScreen />)

    expect(mockLeaveToHome).toHaveBeenCalledTimes(1)
    expect(mockSeed).not.toHaveBeenCalled()
    expect(mockReset).not.toHaveBeenCalled()
  })

  it("seeds requested locale/theme and dismisses to a tab route", async () => {
    mockParams = { locale: "en", theme: "dark", screen: "calendar" }

    await render(<DevScreenshotScreen />)

    await waitFor(() => {
      expect(mockSeed).toHaveBeenCalledWith({ locale: "en", theme: "dark" })
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/calendar")
    })
  })

  it("replaces into /tasks so the native stack back button stays intact", async () => {
    mockParams = { locale: "fr", theme: "light", screen: "tasks" }

    await render(<DevScreenshotScreen />)

    await waitFor(() => {
      expect(mockSeed).toHaveBeenCalledWith({ locale: "fr", theme: "light" })
      expect(mockRouter.replace).toHaveBeenCalledWith("/tasks")
    })
  })

  it("supports action=reset to exit screenshot demo mode", async () => {
    mockParams = { action: "reset" }

    await render(<DevScreenshotScreen />)

    await waitFor(() => {
      expect(mockReset).toHaveBeenCalledTimes(1)
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/")
    })
  })
})
