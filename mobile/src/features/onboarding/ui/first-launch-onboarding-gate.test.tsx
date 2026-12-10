import { render, renderHook } from "@testing-library/react-native"
import { router } from "expo-router"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { isFirstLaunchOnboardingHandled } from "@/features/onboarding/store"
import { getBoolean, remove, setBoolean, STORAGE_KEYS } from "@/storage"

import {
  FirstLaunchOnboardingGate,
  useMarkFirstLaunchOnboardingHandledOnLeave,
} from "./first-launch-onboarding-gate"

let mockPathname = "/"
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  usePathname: () => mockPathname,
}))
jest.mock("@/features/calendar-sources/data", () => ({
  useUserCalendarsSnapshot: jest.fn(),
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))

const mockSnapshot = useUserCalendarsSnapshot as jest.Mock
const snapshot = (count: number, ready = true) => ({
  calendars: Array.from({ length: count }, (_, i) => ({ id: `cal-${i}` })),
  ready,
  revision: ready ? "1" : "pending",
})

beforeEach(() => {
  jest.clearAllMocks()
  mockPathname = "/"
  remove(STORAGE_KEYS.firstLaunchOnboardingHandled)
  remove(STORAGE_KEYS.migrationSuppressed)
  mockSnapshot.mockReturnValue(snapshot(0))
  ;(isLegacyMigrationPending as jest.Mock).mockReturnValue(false)
})

describe("FirstLaunchOnboardingGate (G3-C1)", () => {
  it("pushes the welcome journey on a fresh install once calendars have loaded", async () => {
    mockSnapshot.mockReturnValue(snapshot(0, false))
    const view = await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()

    mockSnapshot.mockReturnValue(snapshot(0))
    await view.rerender(<FirstLaunchOnboardingGate />)
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith("/onboarding")

    // Decided once per process: later renders never push again.
    await view.rerender(<FirstLaunchOnboardingGate />)
    expect(router.push).toHaveBeenCalledTimes(1)
    // Presenting alone does not mark it handled: process death mid-journey
    // offers onboarding again on the next launch.
    expect(isFirstLaunchOnboardingHandled()).toBe(false)
  })

  it("never presents to a migrated Flutter student, even with zero calendars", async () => {
    setBoolean(STORAGE_KEYS.migrationSuppressed, true)
    await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
  })

  it("waits out a v3 migration that is still retrying, without marking it handled", async () => {
    ;(isLegacyMigrationPending as jest.Mock).mockReturnValue(true)
    await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
    expect(isFirstLaunchOnboardingHandled()).toBe(false)
  })

  it("records an existing student holding calendars as handled, without presenting", async () => {
    mockSnapshot.mockReturnValue(snapshot(2))
    const view = await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
    expect(getBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled)).toBe(true)

    // Deleting the last calendar later never turns into a redirect loop.
    await view.unmount()
    mockSnapshot.mockReturnValue(snapshot(0))
    await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
  })

  it("does not present again once onboarding was left or skipped", async () => {
    setBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled, true)
    await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
  })

  it("does not hijack a cold deep link to another route", async () => {
    mockPathname = "/personal-event-form"
    await render(<FirstLaunchOnboardingGate />)
    expect(router.push).not.toHaveBeenCalled()
  })
})

describe("useMarkFirstLaunchOnboardingHandledOnLeave", () => {
  it("marks first-launch onboarding handled when the Stack unmounts", async () => {
    const hook = await renderHook(() =>
      useMarkFirstLaunchOnboardingHandledOnLeave(),
    )
    expect(isFirstLaunchOnboardingHandled()).toBe(false)
    await hook.unmount()
    expect(isFirstLaunchOnboardingHandled()).toBe(true)
  })
})
