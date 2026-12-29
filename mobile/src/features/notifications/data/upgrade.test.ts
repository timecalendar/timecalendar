import type { MigrationRun } from "@/db/legacy-migration"
import {
  getBoolean,
  getString,
  remove,
  setBoolean,
  STORAGE_KEYS,
} from "@/storage"

import { getIsActive, setIsActive } from "./prefs"
import {
  dismissNotificationInvitation,
  offerNotificationsAfterImport,
} from "./upgrade"

const keys = STORAGE_KEYS
const settled = { state: "SETTLED_SUCCESS" } as MigrationRun

beforeEach(() => {
  for (const key of Object.values(keys)) remove(key)
})

it.each([null, settled])(
  "keeps a phone without an old timetable out %#",
  (run) => {
    offerNotificationsAfterImport(run)
    expect(getString(keys.notificationUpgrade)).toBeUndefined()
  },
)

it("offers once, after the import, and never takes Flutter's default as a choice", () => {
  setBoolean(keys.notificationIsActive, true)
  setBoolean(keys.migrationSuppressed, true)
  offerNotificationsAfterImport({ ...settled, state: "IN_PROGRESS" })
  expect(getString(keys.notificationUpgrade)).toBeUndefined()
  offerNotificationsAfterImport(settled)
  expect(getString(keys.notificationUpgrade)).toBe("offer")
  dismissNotificationInvitation()
  offerNotificationsAfterImport(settled)
  expect(getString(keys.notificationUpgrade)).toBe("dismissed")
  expect(getBoolean(keys.notificationRemoteChoice)).toBeUndefined()
  expect(getIsActive()).toBe(false)
})

it.each([true, false])("respects a deliberate choice (%s)", (choice) => {
  setIsActive(choice)
  setBoolean(keys.migrationSuppressed, true)
  offerNotificationsAfterImport(settled)
  expect(getIsActive()).toBe(choice)
  expect(getString(keys.notificationUpgrade)).toBeUndefined()
})
