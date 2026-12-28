/** @jest-environment ./jest/node-environment.js */

// It gives the session of the phone to leaving.
import "@/features/account/data/session"

import fs from "node:fs"
import path from "node:path"

import { queryClient } from "@/api/query-client"
import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import {
  getString,
  remove,
  setString,
  STORAGE_KEYS,
  STORAGE_KEY_CLASSIFICATION,
} from "@/storage"
import { SECURE_KEYS, SECURE_KEYS_AT_REMOVAL } from "@/storage/secure"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  files,
  pictures,
  scheduled,
  secrets,
  tray,
  watch,
  widget,
} from "@/test-support/phone-stores"
import { restartApp } from "@/updates/restart-app"

import { PHONE_STORES } from "./erase-phone"
import { eraseEverything } from "./leaving"
import { hasPhoneSession } from "./phone-session"

// A declaration: `jest.mock` calls it before the rest of this file runs.
function mockFakes() {
  return jest.requireActual<typeof import("@/test-support/phone-stores")>(
    "@/test-support/phone-stores",
  )
}

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-secure-store", () => mockFakes().secureStore)
jest.mock("expo-notifications", () => mockFakes().notifications)
jest.mock("expo-image", () => mockFakes().image)
jest.mock("expo-file-system", () => mockFakes().fileSystem)
jest.mock(
  "../../../../../modules/schedule-widget",
  () => mockFakes().scheduleWidget,
)
jest.mock("../../../../../modules/watch-link", () => mockFakes().watchLink)
jest.mock("../../../../../modules/legacy-migration-source", () => ({
  getLegacyMigrationSource: () =>
    Promise.resolve({ database: { uri: "file:///simple_database.db" } }),
}))
jest.mock("@/updates/restart-app", () => ({
  restartApp: jest.fn(() => Promise.resolve()),
}))

// The test finds the stores of the phone by itself, fills each one, removes the data,
// and reads what is left. What may stay is written here with its reason. So a new
// table, key, secret, library or file that nobody thought about fails.

const ROOT = path.join(__dirname, "../../../../..")
const SRC = path.join(ROOT, "src")

const SETTING = "a setting of the app, not data of the student"

const STAYS: Record<string, string> = {
  "table legacy_migration_run":
    "counts what the old app gave, holds no content",
  "table legacy_migration_report_outbox":
    "a report of counts, waits to be sent",

  "key settings.themePreference": SETTING,
  "key settings.languagePreference": SETTING,
  "key settings.timezonePreference": SETTING,
  "key settings.lastManualTimezone": SETTING,
  "key settings.showWeekends": SETTING,
  "key settings.calendarView": SETTING,
  "key settings.calendarView.regular": SETTING,
  "key settings.calendarZoomPixelsPerHour": SETTING,
  "key settings.calendarZoomPixelsPerHour.regular": SETTING,
  "key navigation.startupTab": SETTING,
  "key classReminders.prefs.v1": SETTING,
  "key changelogSeenVersion": "the version whose news was read",
  "key legacyMigration.nativeEdits.v1": "hashes of settings, for the import",
  "key backendEnvironment.selected": "the server of a test build",
  "key backendEnvironment.resetJournal": "the change of server of a test build",
  "key dev.screenshotNowIso": "the clock of a development build",
  "key notifications.legacyTokenCleanupDone": "a cleaning done once per phone",
  "key notifications.permissionRequested": "the phone was asked once",
  "key notifications.permissionRequestedInstallId": "the phone was asked once",
  "key notifications.registrationToEnd":
    "the push registration, until the server has ended it",

  "key watch.lastRevision":
    "the number of the last document for the watch: the next one must be higher",

  "secret leavingAccount.sessionsToEnd":
    "the session, until the login server has ended it",
}

// Each library with native code, and what it keeps: a name of `PHONE_STORES`, or why
// nothing of the student is in it.
const NOTHING = "keeps nothing"
const LIBRARIES: Record<string, string> = {
  "@expo/ui": NOTHING,
  "@react-native-firebase/app": "the id of the installation, nothing else",
  "@react-native-firebase/crashlytics": "error reports without data",
  "@react-native-firebase/messaging": "push registration",
  expo: NOTHING,
  "expo-application": NOTHING,
  "expo-blur": NOTHING,
  "expo-camera": "reads a code, takes no picture",
  "expo-clipboard": "reads a text, writes nothing",
  "expo-constants": NOTHING,
  "expo-crypto": NOTHING,
  "expo-dev-client": NOTHING,
  "expo-device": NOTHING,
  "expo-file-system": "data of the old app",
  "expo-font": NOTHING,
  "expo-glass-effect": NOTHING,
  "expo-haptics": NOTHING,
  "expo-image": "downloaded pictures",
  "expo-linking": NOTHING,
  "expo-localization": NOTHING,
  "expo-modules-core": NOTHING,
  "expo-network": NOTHING,
  "expo-notifications": "scheduled notifications",
  "expo-router": NOTHING,
  "expo-secure-store": "secure storage",
  "expo-splash-screen": NOTHING,
  "expo-sqlite": "database",
  "expo-status-bar": NOTHING,
  "expo-symbols": NOTHING,
  "expo-system-ui": NOTHING,
  "expo-updates": "versions of the app",
  "expo-web-browser": "the browser of the student, not ours",
  "react-native": NOTHING,
  "react-native-gesture-handler": NOTHING,
  "react-native-keyboard-controller": NOTHING,
  "react-native-mmkv": "key-value storage",
  "react-native-nitro-modules": NOTHING,
  "react-native-pager-view": NOTHING,
  "react-native-reanimated": NOTHING,
  "react-native-safe-area-context": NOTHING,
  "react-native-screens": NOTHING,
  "react-native-worklets": NOTHING,

  "modules/background-start":
    "in test builds only, the names and times of its steps",
  "modules/calendar-focus-observer": NOTHING,
  "modules/compose-semantics": NOTHING,
  "modules/layout-metrics": NOTHING,
  "modules/legacy-migration-source": "data of the old app",
  "modules/schedule-widget": "widget",
  "modules/watch-link": "watch",
}

/** Who opens a store. A second one would hold data that no key or table names. */
const OPENINGS: Record<string, string[]> = {
  "createMMKV(": ["storage/index.ts"],
  "openDatabaseSync(": ["db/index.ts"],
  "new QueryClient(": ["api/query-client.ts"],
  'from "expo-secure-store"': ["storage/secure.ts"],
  'from "expo-file-system"': [
    "features/account/data/leaving/erase-phone.ts",
    "features/legacy-migration/data/native-source.ts",
  ],
}

const isFile = (...parts: string[]) => fs.existsSync(path.join(...parts))

const hasNativeCode = (folder: string) =>
  isFile(folder, "expo-module.config.json") ||
  isFile(folder, "android/build.gradle") ||
  isFile(folder, "android/build.gradle.kts") ||
  fs.readdirSync(folder).some((file) => file.endsWith(".podspec"))

function nativeLibraries(): string[] {
  const { dependencies } = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
  ) as { dependencies: Record<string, string> }
  return [
    ...Object.keys(dependencies).filter((name) =>
      hasNativeCode(path.join(ROOT, "node_modules", name)),
    ),
    ...fs
      .readdirSync(path.join(ROOT, "modules"))
      .map((name) => `modules/${name}`),
  ]
}

const unknownLibraries = (libraries: string[]) =>
  libraries.filter((name) => !LIBRARIES[name])

type Sources = Record<string, string>

const appSources = (): Sources =>
  Object.fromEntries(
    fs
      .readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .map((file) => file.split(path.sep).join("/"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => !file.startsWith("test-support/"))
      .map((file) => [file, fs.readFileSync(path.join(SRC, file), "utf8")]),
  )

const openings = (sources: Sources) =>
  Object.fromEntries(
    Object.keys(OPENINGS).map((call) => [
      call,
      Object.keys(sources)
        .filter((file) => sources[file]!.includes(call))
        .sort(),
    ]),
  )

let database: NodeExpoDatabase

function fillPhone(): void {
  for (const table of Object.keys(dump(database))) {
    const columns = database.sqlite
      .prepare(`PRAGMA table_info("${table}")`)
      .all() as { name: string }[]
    database.sqlite.exec(
      `INSERT INTO "${table}" (${columns.map(({ name }) => `"${name}"`).join()})
       VALUES (${columns.map(() => "1").join()})`,
    )
  }
  for (const key of Object.values(STORAGE_KEYS)) setString(key, "filled")
  for (const key of Object.values(SECURE_KEYS)) secrets.set(key, "filled")
  queryClient.setQueryData(["timetable"], "filled")
  widget.snapshot = "filled"
  watch.document = "filled"
  scheduled.add("tc-class-reminder:maths")
  tray.add("Maths moved to 10:00")
  pictures.add("guide.png")
  files.add("file:///simple_database.db")
}

function whatIsLeft(): string[] {
  return [
    ...Object.entries(dump(database))
      .filter(([, rows]) => rows.length > 0)
      .map(([name]) => `table ${name}`),
    ...Object.values(STORAGE_KEYS)
      .filter((key) => getString(key) !== undefined)
      .map((key) => `key ${key}`),
    ...[...secrets.keys()].map((key) => `secret ${key}`),
    ...(queryClient.getQueryCache().getAll().length > 0 ? ["query cache"] : []),
    ...(widget.snapshot === null ? [] : ["widget"]),
    // The empty one replaces it, on the watch too.
    ...(watch.document?.includes('"state":"empty"') ? [] : ["watch"]),
    ...[...scheduled, ...tray].map((id) => `notification ${id}`),
    ...[...pictures, ...files].map((file) => `file ${file}`),
  ]
}

const uncovered = () => whatIsLeft().filter((name) => !STAYS[name])

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  database.sqlite.exec("PRAGMA query_only = OFF")
  setDataRemoval("none")
  clearAppDatabase(database)
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  secrets.clear()
  jest.mocked(restartApp).mockClear()
})

afterAll(() => queryClient.clear())

it("leaves nothing of the student in any store of the phone", async () => {
  fillPhone()
  const before = whatIsLeft()
  expect(before).toEqual(
    expect.arrayContaining(["table user_calendars", "key hiddenEvents.set"]),
  )

  await eraseEverything()

  expect(uncovered()).toEqual([])
  expect(restartApp).toHaveBeenCalledTimes(1)
  // A reason for something that no longer stays is a reason to delete.
  expect(whatIsLeft().sort()).toEqual(Object.keys(STAYS).sort())
})

it("knows every library with native code, and every place that opens a store", () => {
  const libraries = nativeLibraries()
  expect(unknownLibraries(libraries)).toEqual([])
  expect(Object.keys(LIBRARIES).sort()).toEqual([...libraries].sort())
  expect(openings(appSources())).toEqual(OPENINGS)
  // Each store that a library keeps is erased by name.
  const erased = Object.values(LIBRARIES).filter((kept) =>
    PHONE_STORES.includes(kept),
  )
  expect(new Set([...erased, "query cache", "shown notifications"])).toEqual(
    new Set(PHONE_STORES),
  )
})

it("has a session to end as soon as the phone keeps a token (T25)", () => {
  const keepsTokens = Object.values(SECURE_KEYS_AT_REMOVAL).includes("erased")
  expect(hasPhoneSession()).toBe(keepsTokens)
})

describe("fails for a store that nobody covered", () => {
  it("a table", async () => {
    database.sqlite.exec("CREATE TABLE diary (text TEXT)")
    fillPhone()
    await eraseEverything()
    expect(uncovered()).toEqual(["table diary"])
    database.sqlite.exec("PRAGMA query_only = OFF; DROP TABLE diary")
  })

  it("a key said to stay, and a secret", async () => {
    Object.assign(STORAGE_KEYS, { diary: "diary.v1" })
    Object.assign(STORAGE_KEY_CLASSIFICATION, {
      "diary.v1": "environment-independent",
    })
    Object.assign(SECURE_KEYS, { session: "session" })
    fillPhone()
    await eraseEverything()
    expect(uncovered()).toEqual(["key diary.v1", "secret session"])
    remove("diary.v1" as never)
    Reflect.deleteProperty(STORAGE_KEYS, "diary")
    Reflect.deleteProperty(STORAGE_KEY_CLASSIFICATION, "diary.v1")
    Reflect.deleteProperty(SECURE_KEYS, "session")
  })

  it("a library, and a second database", () => {
    expect(unknownLibraries([...nativeLibraries(), "expo-calendar"])).toEqual([
      "expo-calendar",
    ])
    expect(
      openings({ ...appSources(), "diary.ts": 'openDatabaseSync("diary.db")' }),
    ).not.toEqual(OPENINGS)
  })
})

it("shows a failure, tells nobody it is done, and erases again", async () => {
  fillPhone()
  database.onExecute = (source) => {
    if (/^delete from "personal_events"/iu.test(source))
      throw new Error("disk full")
  }
  await eraseEverything()
  expect(getDataRemoval()).toBe("failed")
  expect(restartApp).not.toHaveBeenCalled()
  expect(getString(STORAGE_KEYS.accountLeaving)).toBe("erasing")

  database.onExecute = undefined
  await eraseEverything()
  expect(uncovered()).toEqual([])
  expect(restartApp).toHaveBeenCalledTimes(1)
})
