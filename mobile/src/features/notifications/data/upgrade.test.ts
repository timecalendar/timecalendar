import type { MigrationRun, NativeProgress } from "@/db/legacy-migration"
import {
  getBoolean,
  getString,
  remove,
  setBoolean,
  setString,
  STORAGE_KEYS,
} from "@/storage"
import { nativeFingerprint } from "@/storage/migration-integrity"

import { getIsActive, setIsActive } from "./prefs"
import {
  dismissNotificationInvitation,
  finishNotificationUpgrade,
  prepareNotificationUpgrade,
} from "./upgrade"

const keys = STORAGE_KEYS
const run = (
  result?: NonNullable<
    NativeProgress["participants"]["notification_calendar"]
  >["result"],
  attemptCount = 1,
) =>
  ({
    attemptCount,
    state: "SETTLED_SUCCESS",
    sqliteCommitted: true,
    progress: {
      version: 1,
      participants: result
        ? {
            notification_calendar: {
              result,
              key: keys.notificationIsActive,
              hash: nativeFingerprint(true),
            },
          }
        : {},
    },
  }) as MigrationRun

beforeEach(() => {
  for (const key of Object.values(keys)) remove(key)
})

it.each([
  [null, true, true],
  [run(), true, true],
  [run("imported"), true, undefined],
  [run("already_present", 2), true, undefined],
  [run("already_present"), true, true],
  [run("skipped_conflict"), true, true],
  [run("imported"), false, false],
  [run("skipped_invalid"), true, undefined],
  [run(undefined, 2), true, undefined],
] as const)("resolves an older v4 choice %#", (journal, value, expected) => {
  setBoolean(keys.notificationIsActive, value)
  prepareNotificationUpgrade(() => journal)
  expect(getBoolean(keys.notificationRemoteChoice)).toBe(expected)
  expect(getIsActive()).toBe(expected === true)
})

it("keeps a fresh install out, even with an empty settled import", () => {
  prepareNotificationUpgrade(() => null)
  finishNotificationUpgrade(run())
  expect(getString(keys.notificationUpgrade)).toBe("checked")
  expect(getIsActive()).toBe(false)
})

it("remembers a previous automatic registration before cleanup", () => {
  setString(keys.notificationRegisteredToken, "old")
  prepareNotificationUpgrade(() => null)
  remove(keys.notificationRegisteredToken)
  finishNotificationUpgrade(null)
  expect(getString(keys.notificationUpgrade)).toBe("previouslyRegistered")
  expect(getIsActive()).toBe(false)
})

it("never promotes a later Flutter write or revives an answered invitation", () => {
  prepareNotificationUpgrade(() => null)
  setBoolean(keys.notificationIsActive, true)
  setBoolean(keys.migrationSuppressed, true)
  finishNotificationUpgrade({ ...run(), state: "IN_PROGRESS" })
  expect(getString(keys.notificationUpgrade)).toBe("checked")
  prepareNotificationUpgrade(() => run())
  finishNotificationUpgrade(run("imported"))
  expect(getIsActive()).toBe(false)
  expect(getString(keys.notificationUpgrade)).toBe("offer")
  dismissNotificationInvitation()
  prepareNotificationUpgrade(() => run())
  finishNotificationUpgrade(run())
  expect(getString(keys.notificationUpgrade)).toBe("dismissed")
  expect(getBoolean(keys.notificationRemoteChoice)).toBeUndefined()
})

it.each([true, false])(
  "retains a deliberate choice (%s) even on a retry",
  (choice) => {
    setIsActive(choice)
    prepareNotificationUpgrade(() => run("imported"))
    setBoolean(keys.migrationSuppressed, true)
    finishNotificationUpgrade(run("imported"))
    expect(getIsActive()).toBe(choice)
    expect(getString(keys.notificationUpgrade)).not.toBe("offer")
  },
)
