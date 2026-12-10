import { render, screen } from "@testing-library/react-native"
import { Text } from "react-native"

import { isLegacyMigrationPending } from "@/features/legacy-migration/data/runtime"
import { remove, setBoolean, setString, STORAGE_KEYS } from "@/storage"

import { StartupTabsGate } from "./startup-tabs-gate"

let mockPathname = "/"
const mockRedirect = jest.fn()
jest.mock("expo-router", () => ({
  usePathname: () => mockPathname,
  Redirect: (props: unknown) => {
    mockRedirect(props)
    return null
  },
}))
jest.mock("@/features/legacy-migration/data/runtime", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
const mockMigrationPending = jest.mocked(isLegacyMigrationPending)

beforeEach(() => {
  mockPathname = "/"
  mockRedirect.mockClear()
  mockMigrationPending.mockReturnValue(false)
  remove(STORAGE_KEYS.startupTab)
  remove(STORAGE_KEYS.migrationSuppressed)
  remove(STORAGE_KEYS.firstLaunchOnboardingHandled)
})
const tree = () => (
  <StartupTabsGate>
    <Text>Tabs</Text>
  </StartupTabsGate>
)

it.each([
  ["a migration with calendars", STORAGE_KEYS.migrationSuppressed],
  [
    "handled first-launch onboarding",
    STORAGE_KEYS.firstLaunchOnboardingHandled,
  ],
])(
  "lands on the calendar tab after %s and permits returning Home",
  async (_, settledFlag) => {
    setString(STORAGE_KEYS.startupTab, "calendar")
    setBoolean(settledFlag, true)
    const view = await render(tree())
    expect(mockRedirect).toHaveBeenCalledWith({ href: "/calendar" })
    expect(screen.queryByText("Tabs")).toBeNull()
    mockPathname = "/calendar"
    await view.rerender(tree())
    mockPathname = "/"
    await view.rerender(tree())
    expect(screen.getByText("Tabs")).toBeTruthy()
  },
)

it("lands on the calendar tab while a v3 migration retry holds onboarding back", async () => {
  setString(STORAGE_KEYS.startupTab, "calendar")
  mockMigrationPending.mockReturnValue(true)
  await render(tree())
  expect(mockRedirect).toHaveBeenCalledWith({ href: "/calendar" })
})

// Regression (G7-#2): a migrated student with no calendars and a "calendar"
// startup screen was redirected off "/" before the onboarding gate decided,
// so first-launch onboarding was silently skipped.
it("stays on Home while first-launch onboarding may still present", async () => {
  setString(STORAGE_KEYS.startupTab, "calendar")
  await render(tree())
  expect(mockRedirect).not.toHaveBeenCalled()
  expect(screen.getByText("Tabs")).toBeTruthy()
})

it.each(["/", "/calendar", "/event-details/cold-notification"])(
  "preserves explicit routes and the normal Home default at %s",
  async (pathname) => {
    mockPathname = pathname
    setBoolean(STORAGE_KEYS.firstLaunchOnboardingHandled, true)
    if (pathname !== "/") setString(STORAGE_KEYS.startupTab, "calendar")
    await render(tree())
    expect(mockRedirect).not.toHaveBeenCalled()
    expect(screen.getByText("Tabs")).toBeTruthy()
  },
)
