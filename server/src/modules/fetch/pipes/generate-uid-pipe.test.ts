import slug from "slug"
import { v5 } from "uuid"
import {
  FetcherCalendarEvent,
  EventType,
} from "modules/fetch/models/event.model"
import generateUidPipe from "modules/fetch/pipes/generate-uid-pipe"

describe("generateUidPipe", () => {
  it("should generate a uid", () => {
    const event: FetcherCalendarEvent = {
      uid: "",
      title: "Cours",
      allDay: false,
      start: new Date("2021-08-30T07:00:00.000Z"),
      end: new Date("2021-08-30T08:00:00.000Z"),
      description: "",
      location: "",
      type: EventType.CLASS,
      teachers: [],
      tags: [],
      fields: {},
    }

    const newEvent = generateUidPipe(event)

    expect(newEvent).toMatchObject({
      ...event,
      uid: "cours-ace971b7-5d14-5a46-bc3a-1b1a0324c907@timecalendar.app",
    })
  })

  it("should not generate a uid for events with an existing uid", () => {
    const event: FetcherCalendarEvent = {
      uid: "EDC903E2-3B29-4E7A-B335-20CF153FEDDB",
      title: "Cours",
      allDay: false,
      start: new Date("2021-08-30T07:00:00.000Z"),
      end: new Date("2021-08-30T08:00:00.000Z"),
      description: "",
      location: "",
      type: EventType.CLASS,
      teachers: [],
      tags: [],
      fields: {},
    }

    const newEvent = generateUidPipe(event)

    expect(newEvent).toMatchObject(event)
  })

  it("produces byte-identical UIDs to uuid.v5 + slug across ASCII, accents, emojis, and empty titles", () => {
    const titles = [
      "Cours",
      "Mathématiques Appliquées - L3",
      "Économie & Droit: Œuvres d'art",
      "Réseau 🔐 & Sécurité 🎓",
      "日本語の授業",
      "   Spaces & Symbols !@#$%   ",
      "",
    ]

    for (let i = 0; i < titles.length; i++) {
      const start = new Date(
        Date.parse("2026-09-01T08:00:00.000Z") + i * 60_000,
      )
      const event: FetcherCalendarEvent = {
        uid: "",
        title: titles[i],
        allDay: false,
        start,
        end: new Date(start.getTime() + 3_600_000),
        description: "",
        location: "",
        type: EventType.CLASS,
        teachers: [],
        tags: [],
        fields: {},
      }

      const hashComponents: string[] = []
      if (event.title) hashComponents.push(event.title)
      if (event.start) hashComponents.push(event.start.toISOString())
      const expectedUuid = v5(hashComponents.join("-"), v5.URL)
      const expectedUid = event.title
        ? `${slug(event.title.substring(0, 10))}-${expectedUuid}@timecalendar.app`
        : `${expectedUuid}@timecalendar.app`

      expect(generateUidPipe(event).uid).toBe(expectedUid)
      // Repeat call hits memoized slug cache
      expect(generateUidPipe(event).uid).toBe(expectedUid)
    }
  })

  it("keeps slug cache bounded past 4096 distinct prefixes without drifting from reference", () => {
    const start = new Date("2026-09-01T08:00:00.000Z")
    for (let i = 0; i < 4_200; i++) {
      const title = `Course${String(i).padStart(4, "0")}`
      const event: FetcherCalendarEvent = {
        uid: "",
        title,
        allDay: false,
        start,
        end: start,
        description: "",
        location: "",
        type: EventType.CLASS,
        teachers: [],
        tags: [],
        fields: {},
      }
      const expectedUuid = v5(`${title}-${start.toISOString()}`, v5.URL)
      expect(generateUidPipe(event).uid).toBe(
        `${slug(title.substring(0, 10))}-${expectedUuid}@timecalendar.app`,
      )
    }
  })
})
