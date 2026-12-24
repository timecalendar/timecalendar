/** @jest-environment ./jest/node-environment.js */

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import migrations from "@/db/migrations/migrations"

import type { UserCalendar } from "./types"

// What is written is read back after a restart: the same file, opened by modules that
// start again. A token is the student's only link to a calendar, so it must survive.

const mockFolder = mkdtempSync(join(tmpdir(), "timecalendar-restart-"))
const mockFile = { name: "" }

jest.mock("expo-sqlite", () => {
  const actual = jest.requireActual<
    typeof import("@/test-support/node-expo-sqlite")
  >("@/test-support/node-expo-sqlite")
  return {
    ...actual,
    openDatabaseSync: () =>
      new actual.NodeExpoDatabase(`${mockFolder}/${mockFile.name}`),
  }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

type Repository = typeof import("./repository")

/** The app starts: new modules, on the database of the last start. */
async function start(): Promise<Repository> {
  jest.resetModules()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { db } = require("@/db") as typeof import("@/db")
  const { migrate } =
    require("drizzle-orm/expo-sqlite/migrator") as typeof import("drizzle-orm/expo-sqlite/migrator")
  await migrate(db, migrations)
  return require("./repository") as Repository
  /* eslint-enable @typescript-eslint/no-require-imports */
}

const calendar: UserCalendar = {
  id: "cal-restart",
  token: "AdWBldUNaMhQfLjGrsAlN",
  name: "ENSEEIHT — 3A SN",
  schoolName: "ENSEEIHT",
  schoolId: "school-1",
  lastUpdatedAt: new Date("2026-06-14T09:00:00.000Z"),
  createdAt: new Date("2026-06-10T08:00:00.000Z"),
  visible: true,
}

let count = 0
beforeEach(() => {
  mockFile.name = `${(count += 1)}.db`
})

afterAll(() => {
  rmSync(mockFolder, { recursive: true, force: true })
})

describe("user-calendars restart durability", () => {
  it("reads back a prior write", async () => {
    await (await start()).upsert(calendar)
    expect(await (await start()).getById("cal-restart")).toEqual({
      ...calendar,
      subscriptionId: expect.any(String) as string,
    })
  })

  it("reads back the token via getByToken after a simulated restart", async () => {
    await (await start()).upsert(calendar)
    const byToken = await (await start()).getByToken("AdWBldUNaMhQfLjGrsAlN")
    expect(byToken?.id).toBe("cal-restart")
  })

  it("an upsert by the same id updates rather than duplicating", async () => {
    const repo = await start()
    await repo.upsert(calendar)
    await repo.upsert({ ...calendar, name: "Renamed" })

    const all = await repo.findAll()
    expect(all).toHaveLength(1)
    expect(all[0]?.name).toBe("Renamed")
  })

  it("a removed calendar is absent after a simulated restart", async () => {
    const first = await start()
    await first.upsert(calendar)
    await first.remove("cal-restart")
    expect(await (await start()).getById("cal-restart")).toBeUndefined()
  })
})
