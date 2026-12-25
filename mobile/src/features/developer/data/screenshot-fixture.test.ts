import { decodeSyncedEventRows } from "@/features/calendar/data"
import { datesInRange } from "@/features/personal-events/data/dates"

import {
  buildScreenshotDataset,
  SCREENSHOT_NOW_ISO,
} from "./screenshot-fixture"

describe("buildScreenshotDataset", () => {
  it.each(["fr", "en"] as const)(
    "produces a valid, localized Computer Science dataset for %s",
    (locale) => {
      const dataset = buildScreenshotDataset(locale)

      expect(dataset.calendars).toHaveLength(1)
      expect(dataset.events.length).toBeGreaterThanOrEqual(15)
      expect(dataset.checklistItems.length).toBeGreaterThanOrEqual(6)

      // Every synced event row decodes cleanly with zero rejections.
      const decoded = decodeSyncedEventRows(
        dataset.events.map((event) => ({
          ...event,
          location: event.location ?? null,
          description: event.description ?? null,
          fields: event.fields ?? null,
        })),
      )
      expect(decoded.accepted).toHaveLength(dataset.events.length)
      expect(
        Object.values(decoded.rejectedCounts).reduce((a, b) => a + b, 0),
      ).toBe(0)

      // At least 3 upcoming exams exist after the frozen screenshot instant.
      const nowMs = new Date(SCREENSHOT_NOW_ISO).getTime()
      const upcomingExams = dataset.events.filter(
        (event) =>
          event.type === "exam" && new Date(event.startsAt).getTime() > nowMs,
      )
      expect(upcomingExams).toHaveLength(3)

      // Every checklist item attaches to an existing seeded event UID.
      const eventUids = new Set(dataset.events.map((event) => event.uid))
      for (const item of dataset.checklistItems) {
        expect(eventUids.has(item.eventUid)).toBe(true)
      }
    },
  )

  it("shows basketball every Thursday, and on Friday in the week it was moved", () => {
    for (const locale of ["fr", "en"] as const) {
      const rows = buildScreenshotDataset(locale).personalEvents
      const dates = datesInRange(
        { rows, marks: [] },
        {
          from: new Date("2026-10-12T00:00:00.000Z"),
          to: new Date("2026-11-02T00:00:00.000Z"),
        },
      )
      expect(
        dates
          .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))
          .map(({ startsAt, series }) => [startsAt, series?.isChanged]),
      ).toEqual([
        ["2026-10-15T16:30:00.000Z", false],
        ["2026-10-23T17:00:00.000Z", true],
        ["2026-10-29T17:30:00.000Z", false],
      ])
    }
  })

  it("localizes titles, locations, and tasks between FR and EN", () => {
    const fr = buildScreenshotDataset("fr")
    const en = buildScreenshotDataset("en")

    expect(fr.events.map((event) => event.uid)).toEqual(
      en.events.map((event) => event.uid),
    )
    expect(fr.events[0]?.title).not.toBe(en.events[0]?.title)
    expect(fr.checklistItems[0]?.content).not.toBe(
      en.checklistItems[0]?.content,
    )
  })
})
