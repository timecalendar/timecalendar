import { act, render } from "@testing-library/react-native"
import { router } from "expo-router"

import {
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { hasPendingNotificationNavigation } from "@/updates/reload-guard"

import { CHANGELOG_PRESENT_DELAY_MS, ChangelogGate } from "./changelog-gate"

const mockIsFocused = jest.fn(() => true)

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useIsFocused: () => mockIsFocused(),
}))
jest.mock("@/updates/reload-guard", () => ({
  hasPendingNotificationNavigation: jest.fn(() => false),
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
jest.mock("@/features/changelog/store", () => {
  const actual = jest.requireActual("@/features/changelog/store")
  return {
    ...actual,
    getChangelogSeenVersion: jest.fn(),
    setChangelogSeenVersion: jest.fn(),
  }
})

const mockGetSeen = getChangelogSeenVersion as jest.Mock
const mockSetSeen = setChangelogSeenVersion as jest.Mock
const mockPush = router.push as jest.Mock
const mockPendingNavigation = jest.mocked(hasPendingNotificationNavigation)
const mockMigrationPending = jest.mocked(isLegacyMigrationPending)

const elapse = () =>
  act(async () => {
    jest.advanceTimersByTime(CHANGELOG_PRESENT_DELAY_MS)
  })

beforeEach(() => {
  jest.clearAllMocks()
  jest.useFakeTimers()
  mockIsFocused.mockReturnValue(true)
  mockPendingNavigation.mockReturnValue(false)
  mockMigrationPending.mockReturnValue(false)
})

afterEach(() => jest.useRealTimers())

describe("ChangelogGate", () => {
  it("silently seeds a fresh or corrupt install", async () => {
    mockGetSeen.mockReturnValue(undefined)
    await render(<ChangelogGate />)
    expect(mockSetSeen).toHaveBeenCalledWith(4)
    await elapse()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it("pushes once for a migrated version across rerenders", async () => {
    mockGetSeen.mockReturnValue(3)
    const view = await render(<ChangelogGate />)
    expect(mockPush).not.toHaveBeenCalled()
    await elapse()
    expect(mockPush).toHaveBeenCalledWith("/changelog-sheet")
    await view.rerender(<ChangelogGate />)
    await elapse()
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockSetSeen).not.toHaveBeenCalled()
  })

  it.each([4, 5])("skips current and future version %d", async (version) => {
    mockGetSeen.mockReturnValue(version)
    await render(<ChangelogGate />)
    await elapse()
    expect(mockGetSeen).toHaveBeenCalledTimes(1)
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockSetSeen).not.toHaveBeenCalled()
  })

  // Regression (G3-Mo3): the sheet was pushed over a cold-start deep link or
  // notification target.
  it("waits while a deep-linked screen covers the tabs, then presents on return", async () => {
    mockGetSeen.mockReturnValue(3)
    mockIsFocused.mockReturnValue(false)
    const view = await render(<ChangelogGate />)
    await elapse()
    expect(mockPush).not.toHaveBeenCalled()

    mockIsFocused.mockReturnValue(true)
    await view.rerender(<ChangelogGate />)
    await elapse()
    expect(mockPush).toHaveBeenCalledTimes(1)
  })

  it("does not present when the tabs lose focus before the delay ends", async () => {
    mockGetSeen.mockReturnValue(3)
    const view = await render(<ChangelogGate />)
    mockIsFocused.mockReturnValue(false)
    await view.rerender(<ChangelogGate />)
    await elapse()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it("yields to a notification tap that claimed the foreground", async () => {
    mockGetSeen.mockReturnValue(3)
    mockPendingNavigation.mockReturnValue(true)
    await render(<ChangelogGate />)
    await elapse()
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockSetSeen).not.toHaveBeenCalled()
  })

  // Regression (G7-#1): a v3 migration retrying a transient failure had not
  // written current_version yet; seeding 4 made the retry hit a native
  // conflict and suppressed the v4 what's new.
  it.each([undefined, 3])(
    "neither seeds nor presents (seen %p) while a v3 migration is pending",
    async (seen) => {
      mockGetSeen.mockReturnValue(seen)
      mockMigrationPending.mockReturnValue(true)
      const view = await render(<ChangelogGate />)
      await elapse()
      await view.rerender(<ChangelogGate />)
      await elapse()
      expect(mockSetSeen).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    },
  )
})
