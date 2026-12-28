/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native"
import { Text } from "react-native"

import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import { legacyMigrationRepository } from "@/db"
import { eraseEverything } from "@/features/account/data/leaving"
import { createLegacyImporter } from "@/features/legacy-migration/data/engine"
import {
  newCounters,
  newDiagnostics,
} from "@/features/legacy-migration/data/types"
import { recordUnknownError } from "@/firebase"
import * as Storage from "@/storage"
import { getString, remove, STORAGE_KEYS } from "@/storage"
import { migrationNativeStore } from "@/storage/migration-participants"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  byteChunks,
  encodeLines,
  FIXTURE_TIME,
  fixtureLines,
  fixtureSource,
} from "@/test-support/legacy-fixtures"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  emptied,
  files,
  fileSystem,
  image,
  notifications,
  scheduled,
  scheduleWidget,
  tray,
  widget,
} from "@/test-support/phone-stores"
import { restartApp } from "@/updates/restart-app"

import { DataRemovalGate } from "./data-removal-gate"

// A declaration: `jest.mock` calls it before the rest of this file runs.
function mockFakes() {
  return jest.requireActual<typeof import("@/test-support/phone-stores")>(
    "@/test-support/phone-stores",
  )
}

const OLD_DATABASE = "file:///simple_database.db"
const COPY_OF_OLD_DATABASE = "file:///~simple_database.db"
const mockDiscover = jest.fn()

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
jest.mock("expo-secure-store", () => mockFakes().secureStore)
jest.mock("expo-notifications", () => mockFakes().notifications)
jest.mock("expo-image", () => mockFakes().image)
jest.mock("expo-file-system", () => mockFakes().fileSystem)
jest.mock(
  "../../../../../modules/schedule-widget",
  () => mockFakes().scheduleWidget,
)
jest.mock("../../../../../modules/legacy-migration-source", () => ({
  getLegacyMigrationSource: () => mockDiscover(),
}))
jest.mock("@/firebase", () => ({
  ...jest.requireActual<object>("@/firebase"),
  recordUnknownError: jest.fn(),
}))
const mockWipe = { keyValues: (): void => undefined }
jest.mock("@/storage", () => ({
  ...jest.requireActual<object>("@/storage"),
  __esModule: true,
  overwriteRemovedValues: () => mockWipe.keyValues(),
}))
jest.mock("@/updates/restart-app", () => ({
  restartApp: jest.fn(() => Promise.resolve()),
}))

// Copies of the data that the system refuses to erase, while the student leaves. The
// app starts again as on a phone: only what is stored is still known.

let database: NodeExpoDatabase

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))

async function startApp(): Promise<RenderResult> {
  setDataRemoval("none")
  database.sqlite.exec("PRAGMA query_only = OFF")
  const view = await render(
    <DataRemovalGate>
      <Text>The app</Text>
    </DataRemovalGate>,
  )
  await settle()
  return view
}

const refuse = () => {
  throw new Error("refused by the system")
}
const refuseTray = () =>
  jest
    .spyOn(notifications, "dismissAllNotificationsAsync")
    .mockRejectedValueOnce(new Error("refused by the system"))

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.restoreAllMocks()
  jest.mocked(restartApp).mockClear()
  jest.mocked(recordUnknownError).mockClear()
  setDataRemoval("none")
  mockWipe.keyValues = () => undefined
  database.openReads.clear()
  database.sqlite.exec("PRAGMA query_only = OFF")
  clearAppDatabase(database)
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  tray.clear()
  tray.add("Maths moved to 10:00")
  files.clear()
  files.add(OLD_DATABASE)
  emptied.clear()
  mockDiscover.mockImplementation(() =>
    Promise.resolve({
      database: files.has(OLD_DATABASE) ? { uri: OLD_DATABASE } : null,
    }),
  )
})
afterEach(() => act(() => setDataRemoval("none")))

const leftKey = () => getString("leavingAccount.copiesLeft")

it("remembers nothing when everything was erased", async () => {
  await eraseEverything()
  expect([...tray, ...files]).toEqual([])
  expect(leftKey()).toBeUndefined()
  expect((await startApp()).getByText("The app")).toBeOnTheScreen()
})

it("does not keep the student out, and erases at the next start what was refused, before the app is shown", async () => {
  refuseTray()
  const refusal = jest
    .spyOn(fileSystem.File.prototype, "delete")
    .mockImplementation(refuse)
  await eraseEverything()
  expect(restartApp).toHaveBeenCalledTimes(1)
  expect(getDataRemoval()).toBe("running")
  expect(tray.size).toBe(1)
  expect(files.size).toBe(1)
  // Names only: nothing of the student.
  expect(leftKey()).toBe('["shown notifications","data of the old app"]')

  refusal.mockRestore()
  let answer: () => void = () => undefined
  jest
    .spyOn(notifications, "dismissAllNotificationsAsync")
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => {
            tray.clear()
            resolve()
          }
        }),
    )
  // Drawn since: it was erased, and is not of the student who left.
  widget.snapshot = "of the next student"
  const view = await startApp()
  expect(view.queryByText("The app")).toBeNull()
  answer()
  await settle()
  expect(view.getByText("The app")).toBeOnTheScreen()
  expect([...tray, ...files]).toEqual([])
  expect(widget.snapshot).toBe("of the next student")
  expect(leftKey()).toBeUndefined()
})

it("tries at each start until it succeeds, and opens the app each time", async () => {
  const refusal = jest
    .spyOn(fileSystem.File.prototype, "delete")
    .mockImplementation(refuse)
  await eraseEverything()
  const second = await startApp()
  expect(second.getByText("The app")).toBeOnTheScreen()
  expect(files.size).toBe(1)
  await second.unmount()
  refusal.mockRestore()
  const third = await startApp()
  expect(third.getByText("The app")).toBeOnTheScreen()
  expect(files.size).toBe(0)
})

it("never erases what the next student has", async () => {
  refuseTray()
  jest
    .spyOn(scheduleWidget, "clearSnapshot")
    .mockRejectedValueOnce(new Error("refused by the system"))
  jest
    .spyOn(notifications, "getAllScheduledNotificationsAsync")
    .mockRejectedValueOnce(new Error("refused by the system"))
  await eraseEverything()
  refuseTray()
  await (await startApp()).unmount()

  tray.add("Physics moved to 14:00")
  widget.snapshot = "of the next student"
  scheduled.add("tc-class-reminder:next")
  await startApp()
  expect([...tray]).toContain("Physics moved to 14:00")
  expect(widget.snapshot).toBe("of the next student")
  expect([...scheduled]).toEqual(["tc-class-reminder:next"])
  scheduled.clear()
})

it("opens the app on a full phone, where what is left cannot be written", async () => {
  jest.spyOn(fileSystem.File.prototype, "delete").mockImplementation(refuse)
  await eraseEverything()
  const full = jest.spyOn(Storage, "setString").mockImplementation(() => {
    throw new Error("No space left")
  })
  expect((await startApp()).getByText("The app")).toBeOnTheScreen()
  expect(full).toHaveBeenCalled()
})

it("counts a copy that does not answer in time, or says no, as refused", async () => {
  jest
    .spyOn(notifications, "dismissAllNotificationsAsync")
    .mockReturnValueOnce(new Promise(() => undefined))
  jest.spyOn(image.Image, "clearDiskCache").mockResolvedValueOnce(false)
  jest.useFakeTimers()
  try {
    const erasing = eraseEverything()
    await jest.advanceTimersByTimeAsync(10_000)
    await erasing
  } finally {
    jest.useRealTimers()
  }
  expect(restartApp).toHaveBeenCalledTimes(1)
  expect(leftKey()).toBe('["shown notifications","downloaded pictures"]')
})

it("lets the student leave when the database cannot be written again, and does it at a next start, with the data of the next student in place", async () => {
  // SQLite refuses to write its file again while a statement is read.
  database.openReads.add(refuse)
  await eraseEverything()
  expect(restartApp).toHaveBeenCalledTimes(1)
  expect(getString(STORAGE_KEYS.accountLeaving)).toBeUndefined()
  expect(leftKey()).toBe('["text removed from the database"]')

  await (await startApp()).unmount()
  expect(leftKey()).toBeDefined()

  database.sqlite.exec("INSERT INTO sync_state (id) VALUES (1)")
  database.openReads.clear()
  // MMKV can lose all its values when it is killed while it writes them again.
  const keyValues = jest.fn()
  mockWipe.keyValues = keyValues
  const rebuild = jest.spyOn(database, "execSync")
  expect((await startApp()).getByText("The app")).toBeOnTheScreen()
  expect(rebuild).toHaveBeenCalledWith("VACUUM;")
  expect(leftKey()).toBeUndefined()
  expect(dump(database).sync_state).toHaveLength(1)
  expect(keyValues).not.toHaveBeenCalled()
})

it("shows the failure when the key-value storage cannot be written again, and the next try does everything", async () => {
  mockWipe.keyValues = refuse
  await eraseEverything()
  expect(getDataRemoval()).toBe("failed")
  expect(restartApp).not.toHaveBeenCalled()
  expect(getString(STORAGE_KEYS.accountLeaving)).toBe("erasing")

  const rebuild = jest.spyOn(database, "execSync")
  const overwrite = jest.fn()
  mockWipe.keyValues = overwrite
  await eraseEverything()
  expect(rebuild).toHaveBeenCalledWith("VACUUM;")
  expect(overwrite).toHaveBeenCalledTimes(1)
  expect(getString(STORAGE_KEYS.accountLeaving)).toBeUndefined()
  expect(restartApp).toHaveBeenCalledTimes(1)
})

it("knows what is left to erase before the last step, where the app can be killed", async () => {
  database.openReads.add(refuse)
  let known: string | undefined
  mockWipe.keyValues = () => {
    known = leftKey()
  }
  await eraseEverything()
  expect(known).toBe('["text removed from the database"]')
})

it("writes the files again after every other store was erased", async () => {
  const steps: string[] = []
  jest
    .spyOn(notifications, "dismissAllNotificationsAsync")
    .mockImplementation(async () => {
      await new Promise((resolve) => setImmediate(resolve))
      steps.push("shown notifications")
    })
  const execute = database.execSync.bind(database)
  jest.spyOn(database, "execSync").mockImplementation((source) => {
    if (source === "VACUUM;") steps.push("database")
    execute(source)
  })
  mockWipe.keyValues = () => void steps.push("key-value storage")
  await eraseEverything()
  expect(steps).toEqual([
    "shown notifications",
    "database",
    "key-value storage",
  ])
})

describe("on a full phone", () => {
  const RETRY = "data-removal-retry"
  const refuseWrites = () =>
    jest.spyOn(Storage, "setString").mockImplementation(() => {
      throw new Error("No space left")
    })

  it("shows the failure when the word of the removal cannot be written, and erases at the next try", async () => {
    const view = await startApp()
    const full = refuseWrites()
    await act(eraseEverything)
    expect(view.getByTestId(RETRY)).toBeOnTheScreen()
    expect(files.size).toBe(1)

    full.mockRestore()
    await act(eraseEverything)
    expect(files.size).toBe(0)
    expect(restartApp).toHaveBeenCalledTimes(1)
  })

  it("ends at the start a removal that was cut, without writing its word again", async () => {
    Storage.setString(STORAGE_KEYS.accountLeaving, "erasing")
    refuseWrites()
    await startApp()
    expect(files.size).toBe(0)
    expect(getString(STORAGE_KEYS.accountLeaving)).toBeUndefined()
    expect(restartApp).toHaveBeenCalledTimes(1)
  })

  it("does not wait without end at the start, when the word cannot be written", async () => {
    Storage.setString(STORAGE_KEYS.accountLeaving, "removing")
    const full = refuseWrites()
    const view = await startApp()
    const retry = view.getByTestId(RETRY)

    full.mockRestore()
    await fireEvent.press(retry)
    await settle()
    expect(files.size).toBe(0)
    expect(restartApp).toHaveBeenCalledTimes(1)
  })

  it("is not done while nobody would know what is left to erase", async () => {
    Storage.setString(STORAGE_KEYS.accountLeaving, "erasing")
    const refusal = jest
      .spyOn(fileSystem.File.prototype, "delete")
      .mockImplementation(refuse)
    const full = refuseWrites()
    const view = await startApp()
    expect(view.getByTestId(RETRY)).toBeOnTheScreen()
    expect(getString(STORAGE_KEYS.accountLeaving)).toBe("erasing")
    expect(restartApp).not.toHaveBeenCalled()

    full.mockRestore()
    refusal.mockRestore()
    await act(eraseEverything)
    expect(files.size).toBe(0)
    expect(restartApp).toHaveBeenCalledTimes(1)
  })

  it("does not start again without end when the word cannot be removed", async () => {
    const removal = jest
      .spyOn(Storage, "remove")
      .mockImplementation(() => undefined)
    const view = await startApp()
    await act(eraseEverything)
    expect(view.getByTestId(RETRY)).toBeOnTheScreen()
    expect(restartApp).not.toHaveBeenCalled()

    removal.mockRestore()
    await act(eraseEverything)
    expect(restartApp).toHaveBeenCalledTimes(1)
  })
})

describe("the database of the old app", () => {
  it("is emptied when it cannot be deleted: the backup of Android takes the file as it is", async () => {
    jest
      .spyOn(fileSystem.File.prototype, "delete")
      .mockImplementationOnce(refuse)
    await eraseEverything()
    expect([...emptied]).toEqual([OLD_DATABASE])
    await startApp()
    expect(files.size).toBe(0)
  })

  it("goes with the copy that stays when the old app was killed", async () => {
    files.add(COPY_OF_OLD_DATABASE)
    await eraseEverything()
    expect([...files]).toEqual([])
  })

  it("stays, empty, until that copy is gone: it tells where the copy is", async () => {
    files.add(COPY_OF_OLD_DATABASE)
    jest
      .spyOn(fileSystem.File.prototype, "delete")
      .mockImplementationOnce(refuse)
    await eraseEverything()
    expect(files.size).toBe(2)
    expect([...emptied]).toEqual([OLD_DATABASE])
    await startApp()
    expect([...files]).toEqual([])
  })

  it("is tried again when it could not be read", async () => {
    mockDiscover.mockRejectedValueOnce(
      Object.assign(new Error("locked"), { code: "SOURCE_OPEN_FAILED" }),
    )
    await eraseEverything()
    expect(files.size).toBe(1)
    await startApp()
    expect(files.size).toBe(0)
  })

  it("does not exist outside the store app: nothing is reported or tried again", async () => {
    mockDiscover.mockRejectedValue(
      Object.assign(new Error("no"), { code: "INELIGIBLE_APPLICATION_ID" }),
    )
    await eraseEverything()
    expect(recordUnknownError).not.toHaveBeenCalled()
    expect(leftKey()).toBeUndefined()
  })

  // The import tries again at the next starts when the file could not be read.
  it("is not imported after the removal, even when its import was still to be tried again", async () => {
    legacyMigrationRepository.saveRun({
      state: "IN_PROGRESS",
      reportId: "10000000-0000-4000-8000-000000000001",
      attemptCount: 1,
      startedAt: FIXTURE_TIME,
      completedAt: null,
      sourceVersion: null,
      sourceSizeBytes: null,
      sourceFingerprint: null,
      sqliteCommitted: false,
      progress: { version: 1, participants: {} },
      counters: newCounters(),
      diagnostics: newDiagnostics(),
      outcome: null,
    })
    jest.spyOn(fileSystem.File.prototype, "delete").mockImplementation(refuse)
    await eraseEverything()
    await startApp()
    expect(files.size).toBe(1)

    const applyEntity = jest.fn(() => "imported" as const)
    await createLegacyImporter({
      repository: { ...legacyMigrationRepository, applyEntity },
      native: migrationNativeStore,
      eligible: () => true,
      discover: () => Promise.resolve(fixtureSource()),
      read: () => byteChunks(encodeLines(fixtureLines())),
      now: () => new Date(FIXTURE_TIME),
      newId: () => "10000000-0000-4000-8000-000000000002",
      release: {
        platform: "android",
        targetAppVersion: "4.0.0",
        targetBuild: "200",
        osMajorVersion: 35,
      },
    })()
    expect(applyEntity).not.toHaveBeenCalled()
    expect(dump(database).legacy_migration_report_outbox).toEqual([])
  })
})
