/** @jest-environment ./jest/node-environment.js */

import { readPersonalEventRowsInRange } from "@/features/personal-events"
import { migrateAppDatabase } from "@/test-support/app-database"

import { seedScreenshotShowcase } from "./screenshot-seed"

jest.mock("@/config/variant", () => ({
  ...jest.requireActual<object>("@/config/variant"),
  isDevVariant: () => true,
}))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

beforeAll(async () => {
  await migrateAppDatabase()
})

it.each([
  ["fr", "Basket"],
  ["en", "Basketball"],
] as const)(
  "plays basketball every Thursday, and on Friday in the week it was moved (%s)",
  async (locale, title) => {
    await seedScreenshotShowcase({ locale, theme: "light" })
    const dates = readPersonalEventRowsInRange({
      from: new Date("2026-10-12T00:00:00.000Z"),
      to: new Date("2026-11-02T00:00:00.000Z"),
    })
    expect(
      dates
        .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))
        .map((date) => [date.startsAt, date.title, date.series?.isChanged]),
    ).toEqual([
      ["2026-10-15T16:30:00.000Z", title, false],
      ["2026-10-23T17:00:00.000Z", title, true],
      ["2026-10-29T17:30:00.000Z", title, false],
    ])
  },
)
