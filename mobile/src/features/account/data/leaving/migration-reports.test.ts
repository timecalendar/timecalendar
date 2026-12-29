/** @jest-environment ./jest/node-environment.js */

import { readFileSync, rmSync } from "node:fs"
import { dirname } from "node:path"
import { AppState } from "react-native"

import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import { legacyMigrationRepository as repository } from "@/db"
import {
  deliverMigrationReports,
  runLegacyMigration,
} from "@/features/legacy-migration/data/runtime"
import { remove, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { FIXTURE_ID } from "@/test-support/legacy-fixtures"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { restartApp } from "@/updates/restart-app"

import { erasePhone } from "./erase-phone"
import { eraseEverything } from "./leaving"

jest.mock("expo-sqlite", () => {
  const real = jest.requireActual<
    typeof import("@/test-support/node-expo-sqlite")
  >("@/test-support/node-expo-sqlite")
  const fs = jest.requireActual<typeof import("node:fs")>("node:fs")
  const os = jest.requireActual<typeof import("node:os")>("node:os")
  const folder = fs.mkdtempSync(`${os.tmpdir()}/erase-reports-`)
  return {
    ...real,
    openDatabaseSync: (name: string) =>
      new real.NodeExpoDatabase(`${folder}/${name}`),
  }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => jest.requireActual("node:crypto"))
jest.mock("expo-application", () => ({
  applicationId: "fr.samuelprak.timecalendar",
}))
jest.mock(
  "expo-secure-store",
  () => jest.requireActual("@/test-support/phone-stores").secureStore,
)
jest.mock(
  "expo-image",
  () => jest.requireActual("@/test-support/phone-stores").image,
)
jest.mock(
  "expo-file-system",
  () => jest.requireActual("@/test-support/phone-stores").fileSystem,
)
jest.mock("@/features/class-reminders/data", () => ({
  clearNotificationTray: jest.fn(),
  cancelAllClassReminders: jest.fn(),
}))
jest.mock("@/features/widgets/data", () => ({ clearWidgetSnapshot: jest.fn() }))
jest.mock("@/features/watch/data", () => ({ clearWatch: jest.fn() }))
jest.mock("@/features/notifications/data", () => ({
  resetNotificationRuntimeState: jest.fn(),
  rememberRegistrationToEnd: jest.fn(),
}))
jest.mock("@/updates/restart-app", () => ({ restartApp: jest.fn() }))
jest.mock("@/features/legacy-migration/data/native-source", () => {
  const fixture = jest.requireActual<
    typeof import("@/test-support/legacy-fixtures")
  >("@/test-support/legacy-fixtures")
  return {
    getLegacyMigrationSource: async () => fixture.fixtureSource(),
    readLegacyBytes: () =>
      fixture.byteChunks(fixture.encodeLines(fixture.fixtureLines())),
  }
})
jest.mock("@/features/environment/data/store", () => ({
  getEffectiveBackendEnvironment: () => "production",
  getEffectiveBackendApiUrl: () => "https://synthetic.invalid",
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  AppState.currentState = "active"
  database = await migrateAppDatabase()
})

beforeEach(async () => {
  setDataRemoval("none")
  database.sqlite.exec("PRAGMA query_only = OFF")
  clearAppDatabase(database)
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  jest.mocked(restartApp).mockClear()
  await runLegacyMigration()
})

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

afterAll(() => {
  const file = database.sqlite.location()!
  database.sqlite.close()
  rmSync(dirname(file), { recursive: true })
})

it.each([200, 400, 503, "offline"])(
  "forgets the report after %s, even when the network returns",
  async (code) => {
    const send = jest.spyOn(globalThis, "fetch")
    if (typeof code === "string")
      send.mockRejectedValueOnce(new Error("offline"))
    else send.mockResolvedValueOnce(new Response("{}", { status: code }))
    send.mockResolvedValue(new Response("{}"))
    await expect(deliverMigrationReports()).resolves.toBe(code === 200)
    expect(send.mock.calls[0]![1]?.body).toContain(FIXTURE_ID)
    await eraseEverything()
    expect(restartApp).toHaveBeenCalledTimes(1)

    // Simulate the next launch with writable SQLite, the old file still
    // available and even the daily retry overdue.
    database.sqlite.exec("PRAGMA query_only = OFF")
    setDataRemoval("none")
    jest.useFakeTimers({ now: Date.now() + 2 * 86_400_000 })
    await runLegacyMigration()
    await expect(deliverMigrationReports()).resolves.toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    expect(dump(database).legacy_migration_report_outbox).toEqual([])
    expect(dump(database).user_calendars).toEqual([])
    expect(readFileSync(database.sqlite.location()!).includes(FIXTURE_ID)).toBe(
      false,
    )
    expect(repository.getRun()).toMatchObject({
      sourceFingerprint: null,
      progress: { integrityReportId: "data-removed", participants: {} },
    })
  },
)

it("clears reports left by an earlier version of erase and refuses new retries", async () => {
  const send = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("{}"))
  const first = repository.pending(new Date().toISOString())[0]!
  repository.enqueue("delivered", first.payload_json, first.created_at)
  repository.delivered("delivered", first.created_at)
  const run = repository.getRun()!
  run.progress.integrityReportId = "data-removed"
  repository.saveRun(run)
  await expect(deliverMigrationReports()).resolves.toBe(true)
  repository.enqueue("retry", first.payload_json, first.created_at)
  expect(dump(database).legacy_migration_report_outbox).toEqual([])
  expect(send).not.toHaveBeenCalled()
})

it.each([200, 400, "offline"])(
  "drops the rest of an active batch after a late %s",
  async (result) => {
    const first = repository.pending(new Date().toISOString())[0]!
    repository.enqueue("second", first.payload_json, first.created_at)
    const pending = Promise.withResolvers<Response>()
    const send = jest
      .spyOn(globalThis, "fetch")
      .mockReturnValue(pending.promise)
    const delivery = deliverMigrationReports()
    expect(send).toHaveBeenCalledTimes(1)
    await eraseEverything()
    expect(send.mock.calls[0]![1]?.signal?.aborted).toBe(true)
    if (typeof result === "string") pending.reject(new Error("offline"))
    else pending.resolve(new Response("{}", { status: result }))
    await expect(delivery).resolves.toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    expect(dump(database).legacy_migration_report_outbox).toEqual([])
  },
)

it("drops a stale batch even if only the database records the removal", async () => {
  const first = repository.pending(new Date().toISOString())[0]!
  repository.enqueue("second", first.payload_json, first.created_at)
  const run = repository.getRun()!
  run.progress.integrityReportId = "second"
  repository.saveRun(run)
  const pending = Promise.withResolvers<Response>()
  const send = jest.spyOn(globalThis, "fetch").mockReturnValue(pending.promise)
  const delivery = deliverMigrationReports()
  await erasePhone()
  pending.resolve(new Response("{}"))
  await expect(delivery).resolves.toBe(true)
  expect(send).toHaveBeenCalledTimes(1)
  expect(repository.getRun()?.progress.integrityReportId).toBe("data-removed")
  expect(dump(database).legacy_migration_report_outbox).toEqual([])
})

it("stops scheduling even if the wipe fails, then erases on retry", async () => {
  database.onExecute = (sql) => {
    if (/delete from legacy_migration_report_outbox/i.test(sql))
      throw new Error("disk full")
  }
  await eraseEverything()
  expect(getDataRemoval()).toBe("failed")
  await expect(deliverMigrationReports()).resolves.toBe(true)
  expect(repository.pending(new Date().toISOString())[0]?.attempt_count).toBe(0)
  database.onExecute = undefined
  await eraseEverything()
  expect(restartApp).toHaveBeenCalledTimes(1)
  expect(dump(database).legacy_migration_report_outbox).toEqual([])
})
