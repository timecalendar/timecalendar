/** @jest-environment ./jest/node-environment.js */
/* eslint-disable no-restricted-imports -- each device needs a database of its own, and client-core does not export its simulator */
import type { SyncStorage } from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { drizzle } from "drizzle-orm/expo-sqlite"

import { createWriters } from "@/db/writers"
import { migrateAppDatabase } from "@/test-support/app-database"
import { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { ALL_CASES } from "../../../client-core/test/sync/simulator/allCases"
import { runCase } from "../../../client-core/test/sync/simulator/runCase"
import {
  drawLines,
  drawScript,
} from "../../../client-core/test/sync/simulator/script"
import { drawSeries } from "../../../client-core/test/sync/simulator/seriesScript"
import { runScript } from "../../../client-core/test/sync/simulator/world"

/**
 * The simulator of client-core, whose devices keep their data in the SQLite of the
 * phone, with its migrations and its writers. The normal run does not match this file,
 * and the checks of the phone play a few scripts of it (`ci-mobile.yml`):
 *
 *     pnpm exec jest --config tools/simulator/jest.config.js --runInBand tools/simulator/simulator.e2e-spec.ts
 *
 * FROM and SCRIPTS choose the random scripts, as `pnpm simulate` does in client-core.
 *
 * Every script runs, those about repeating events too. Two things are not the phone yet:
 * - Its new version says format 2. The phone says 1 until it shows repeating events
 *   (`PHONE_SYNC_FORMAT`): it is the version that `upgrade` with `first` gives.
 * - Each version of the app has the storage of today. An older one has its own engine
 *   and its own lists (`vite.ts`), and not its older tables.
 */
const FROM = Number(process.env.FROM ?? 1)
const SCRIPTS = Number(process.env.SCRIPTS ?? 200)
/** Several runs at the same time: each takes its part of the scripts written by hand. */
const PARTS = Number(process.env.PARTS ?? 1)
const PART = Number(process.env.PART ?? 0)

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))

/**
 * The judge compares texts. The phone writes the same instant without its zero
 * milliseconds, and the same class with its names in another order.
 */
const tidy = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(tidy)
  if (typeof value !== "object" || value === null) return value
  const all = value as Record<string, unknown>
  if (typeof all.startsAt === "string" && typeof all.endsAt === "string")
    return {
      startsAt: new Date(all.startsAt).toISOString(),
      endsAt: new Date(all.endsAt).toISOString(),
    }
  const names =
    "titleKey" in all
      ? CLASS_FIELDS.filter((name) => name in all)
      : Object.keys(all)
  return Object.fromEntries(names.map((name) => [name, tidy(all[name])]))
}
const CLASS_FIELDS = [
  "uid",
  "title",
  "titleKey",
  "start",
  "end",
  "location",
  "calendarId",
  "hadTwin",
]

const createStorage = (): SyncStorage => {
  const phone = drizzle(new NodeExpoDatabase() as never)
  const ready = migrateAppDatabase(phone)
  const { syncStorage } = createWriters(phone, queueEdit)
  // The world asks for a storage at once, and the migrator of the app takes a moment.
  return Object.fromEntries(
    Object.entries(syncStorage).map(([name, call]) => [
      name,
      typeof call !== "function"
        ? call
        : async (...given: unknown[]) => {
            await ready
            return tidy(
              await (call as (...all: unknown[]) => unknown)(...given),
            )
          },
    ]),
  ) as unknown as SyncStorage
}

describe("the scripts written by hand, on the storage of the phone", () => {
  it.each(ALL_CASES.filter((_, index) => index % PARTS === PART))(
    "$name",
    async (one) => {
      const { failure, used } = await runCase(one, { createStorage })
      expect(failure).toBeNull()
      expect(used).toEqual(one.accepts)
    },
  )
})

it.each([
  { about: "everything", draw: (seed: number) => drawScript(seed) },
  { about: "repeating events", draw: drawSeries },
  { about: "texts thrown away or brought back", draw: drawLines },
])(
  `keeps every promise in ${SCRIPTS} random scripts about $about, from ${FROM}`,
  async ({ draw }) => {
    const failures: string[] = []
    for (let seed = FROM; seed < FROM + SCRIPTS; seed += 1) {
      const { failure } = await runScript(draw(seed), { createStorage })
      if (failure) failures.push(`${seed}: ${failure.message}`)
      if (failures.length === 5) break
    }
    expect(failures).toEqual([])
  },
)
