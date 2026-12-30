/** @jest-environment ./jest/node-environment.js */

import { getString, remove, STORAGE_KEYS } from "@/storage"
import { migrationNativeStore } from "@/storage/migration-participants"
import {
  byteChunks,
  encodeLines,
  FIXTURE_CALENDAR,
  FIXTURE_CHECKLIST,
  FIXTURE_HIDDEN,
  FIXTURE_ID,
  FIXTURE_TIME,
  fixtureLines,
  fixtureSource,
  legacyLine,
} from "@/test-support/legacy-fixtures"
import { openMigrationTestDatabase } from "@/test-support/migration-sqlite"

import { createLegacyImporter } from "./engine"

jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

let mockDb: ReturnType<typeof openMigrationTestDatabase>["db"]
jest.mock("@/db", () => {
  const actual = jest.requireActual<typeof import("@/db")>("@/db")
  const { replaceCalendarEventRows } =
    jest.requireActual<typeof import("@/db/class-rows")>("@/db/class-rows")
  return Object.defineProperty(
    {
      ...actual,
      replaceCalendarEvents: (
        tx: Parameters<typeof actual.replaceCalendarEvents>[0],
        rows: Parameters<typeof actual.replaceCalendarEvents>[1],
      ) => replaceCalendarEventRows(mockDb.$client, tx, rows),
    },
    "db",
    {
      get: () => mockDb,
    },
  )
})

it("keeps tasks, personal data and hidden filters across refreshes of an unnamed calendar", async () => {
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  const fixture = openMigrationTestDatabase()
  mockDb = fixture.db
  const { replaceAll } = jest.requireActual<
    typeof import("@/features/calendar/data/sync/repository")
  >("@/features/calendar/data/sync/repository")
  try {
    const input = encodeLines([
      ...fixtureLines(),
      legacyLine("user_calendars", FIXTURE_ID, {
        ...FIXTURE_CALENDAR,
        name: "",
      }),
      legacyLine("checklist_items", "live", {
        ...FIXTURE_CHECKLIST,
        uuid: "live",
        deletedAt: null,
      }),
    ])
    await createLegacyImporter({
      repository: fixture.repository,
      native: migrationNativeStore,
      eligible: () => true,
      discover: async () => fixtureSource(),
      read: () => byteChunks(input),
      now: () => new Date(FIXTURE_TIME),
      newId: () => "10000000-0000-4000-8000-000000000001",
      release: {
        platform: "android",
        targetAppVersion: "4.0.0",
        targetBuild: "200",
        osMajorVersion: 35,
      },
    })()
    const checklist = fixture.database
      .prepare("SELECT * FROM checklist_items")
      .all()
    expect(checklist).toContainEqual(
      expect.objectContaining({
        uuid: "live",
        content: FIXTURE_CHECKLIST.content,
      }),
    )
    const personal = fixture.database
      .prepare("SELECT * FROM personal_events")
      .all()
    const event = {
      uid: "synthetic-school-event",
      title: "synthetic synced class",
      color: "#ABCDEF",
      groupColor: "#ABCDEF",
      startsAt: FIXTURE_TIME,
      endsAt: FIXTURE_TIME,
      exportedAt: FIXTURE_TIME,
      location: null,
      description: null,
      allDay: false,
      teachers: "[]",
      tags: "[]",
      fields: null,
      type: "cm",
      userCalendarId: FIXTURE_ID,
    }
    const expectTasksWithClass = () =>
      expect(
        fixture.database.prepare("SELECT * FROM checklist_items").all(),
      ).toEqual(
        checklist.map((task) => ({
          ...task,
          owner: expect.stringMatching(
            /^\{"class":\{.*"uid":"synthetic-school-event"/u,
          ),
        })),
      )
    await replaceAll([event])
    expectTasksWithClass()
    expect(
      fixture.database.prepare("SELECT name FROM user_calendars").all(),
    ).toEqual([{ name: "" }])
    await replaceAll([])
    await replaceAll([{ ...event, title: "refreshed class" }])
    expect(
      fixture.database.prepare("SELECT title FROM calendar_events").get()
        ?.title,
    ).toBe("refreshed class")
    expectTasksWithClass()
    expect(
      fixture.database.prepare("SELECT * FROM personal_events").all(),
    ).toEqual(personal)
    expect(JSON.parse(getString(STORAGE_KEYS.hiddenEvents)!)).toEqual(
      FIXTURE_HIDDEN,
    )
  } finally {
    fixture.database.close()
  }
})
