import { decodeSyncedEventRows } from "@/features/calendar/data"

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
