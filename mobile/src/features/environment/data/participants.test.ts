import {
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  type NotificationRequest,
} from "expo-notifications"

import { rebuildDatabaseFile } from "@/db"
import { resetClassReminderRuntimeState } from "@/features/class-reminders/data"
import { clearWatch } from "@/features/watch/data"
import { clearSnapshot } from "@/features/widgets/data/native-bridge"
import { recordUnknownError } from "@/firebase"
import { overwriteRemovedValues } from "@/storage"

import { resetDeviceScheduleSurfaces, wipeRemovedText } from "./participants"

// Only the two native edges are faked: the class-reminder namespace filter and
// the widget bridge run for real, so these cases prove what a switch actually
// asks the OS to drop.
jest.mock("expo-notifications", () => ({
  addNotificationResponseReceivedListener: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  cancelAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve()),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  getAllScheduledNotificationsAsync: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: "date" },
  scheduleNotificationAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}))
jest.mock("@/features/widgets/data/native-bridge", () => ({
  clearSnapshot: jest.fn(() => Promise.resolve()),
  setSnapshot: jest.fn(() => Promise.resolve()),
}))
jest.mock("@/features/watch/data", () => ({ clearWatch: jest.fn() }))
jest.mock("@/db", () => ({
  ...jest.requireActual("@/db"),
  rebuildDatabaseFile: jest.fn(),
}))
jest.mock("@/storage", () => ({
  ...jest.requireActual("@/storage"),
  overwriteRemovedValues: jest.fn(),
}))
jest.mock("@/firebase", () => ({
  ...jest.requireActual("@/firebase"),
  recordUnknownError: jest.fn(),
}))

const pending = (...identifiers: string[]) =>
  identifiers.map((identifier) => ({ identifier }) as NotificationRequest)

beforeEach(() => {
  jest.clearAllMocks()
  resetClassReminderRuntimeState()
  jest
    .mocked(getAllScheduledNotificationsAsync)
    .mockResolvedValue(
      pending(
        "tc-class-reminder:first-class:tp:1765695600000:abc",
        "tc-class-reminder:briefing:2026-12-15:1765740600000:def",
        "fcm-schedule-change",
        "another-feature:alarm",
      ),
    )
})

it("wipes the widget snapshot, the watch and every class reminder, and nothing else", async () => {
  await resetDeviceScheduleSurfaces()

  expect(clearSnapshot).toHaveBeenCalledTimes(1)
  expect(clearWatch).toHaveBeenCalledTimes(1)
  expect(
    jest.mocked(cancelScheduledNotificationAsync).mock.calls.map(([id]) => id),
  ).toEqual([
    "tc-class-reminder:first-class:tp:1765695600000:abc",
    "tc-class-reminder:briefing:2026-12-15:1765740600000:def",
  ])
  expect(recordUnknownError).not.toHaveBeenCalled()
})

it("still cancels the reminders and never strands the switch when the widget host fails", async () => {
  jest.mocked(clearSnapshot).mockRejectedValueOnce(new Error("no app group"))

  await expect(resetDeviceScheduleSurfaces()).resolves.toBeUndefined()

  expect(cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2)
  expect(recordUnknownError).toHaveBeenCalledWith(
    new Error("no app group"),
    "environment/reset-device-surfaces",
  )
})

it("still clears the widgets when the notification center cannot be read", async () => {
  jest
    .mocked(getAllScheduledNotificationsAsync)
    .mockRejectedValueOnce(new Error("notification center unavailable"))

  await expect(resetDeviceScheduleSurfaces()).resolves.toBeUndefined()

  expect(clearSnapshot).toHaveBeenCalledTimes(1)
  expect(recordUnknownError).toHaveBeenCalledTimes(1)
})

it("writes both files again, and never strands the switch when one cannot be", () => {
  jest.mocked(rebuildDatabaseFile).mockImplementationOnce(() => {
    throw new Error("disk full")
  })

  wipeRemovedText()

  expect(overwriteRemovedValues).toHaveBeenCalledTimes(1)
  expect(recordUnknownError).toHaveBeenCalledWith(
    new Error("disk full"),
    "environment/wipe-removed-text",
  )
})
