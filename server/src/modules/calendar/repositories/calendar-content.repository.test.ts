import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarModule } from "modules/calendar/calendar.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import {
  areCalendarEventsContentEqual,
  CalendarContentRepository,
} from "modules/calendar/repositories/calendar-content.repository"
import { EventType } from "modules/fetch/models/event.model"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("CalendarContentRepository (PostgreSQL)", () => {
  let app: NestExpressApplication
  let repository: CalendarContentRepository
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarModule] })
    repository = app.get(CalendarContentRepository)
    dataSource = app.get(DataSource)
  })

  afterAll(async () => {
    await app.close()
  })

  const baseEvent = (overrides: Partial<CalendarEvent> = {}): CalendarEvent =>
    calendarEventFactory.build({
      uid: "evt-1",
      title: "Algèbre",
      startsAt: new Date("2026-09-01T08:00:00.000Z"),
      endsAt: new Date("2026-09-01T10:00:00.000Z"),
      location: "Salle B12",
      allDay: false,
      description: "Groupe L1",
      teachers: ["DUPONT Marie"],
      tags: [{ name: "TD", color: "#3498db", icon: "school" }],
      type: EventType.TD,
      fields: { canceled: false },
      exportedAt: new Date("2026-09-01T07:00:00.000Z"),
      source: { title: "ALG1 Algèbre", location: "B12" },
      ...overrides,
    })

  const readTuple = async (calendarId: string) => {
    const rows: { ctid: string; xmin: string }[] = await dataSource.query(
      `SELECT ctid::text AS ctid, xmin::text AS xmin
       FROM "calendar_content"
       WHERE "calendarId" = $1`,
      [calendarId],
    )
    return rows[0]
  }

  it("skips UPDATE and preserves (ctid, xmin) when only exportedAt changes", async () => {
    const calendar = await calendarFactory().create()
    await repository.saveWithTransaction(
      calendar.id,
      { events: [baseEvent()] },
      async () => undefined,
    )

    const before = await readTuple(calendar.id)
    let seenPreviousCount = -1
    const inSameTransaction = jest.fn(async (_manager, previousContent) => {
      seenPreviousCount = previousContent?.events.length ?? -1
    })

    await repository.saveWithTransaction(
      calendar.id,
      {
        events: [
          baseEvent({ exportedAt: new Date("2026-09-02T12:00:00.000Z") }),
        ],
      },
      inSameTransaction,
    )

    const after = await readTuple(calendar.id)
    expect(after).toEqual(before)
    expect(inSameTransaction).toHaveBeenCalledTimes(1)
    expect(seenPreviousCount).toBe(1)
  })

  it.each<[string, Partial<CalendarEvent> & Record<string, unknown>]>([
    ["uid", { uid: "evt-2" }],
    ["title", { title: "Analyse" }],
    ["location", { location: "Amphi A" }],
    ["description", { description: "Nouvelle remarque" }],
    ["startsAt", { startsAt: new Date("2026-09-01T09:00:00.000Z") }],
    ["endsAt", { endsAt: new Date("2026-09-01T11:00:00.000Z") }],
    ["allDay", { allDay: true }],
    ["type", { type: EventType.CM }],
    ["teachers", { teachers: ["DUPONT Marie", "MARTIN Paul"] }],
    ["tags", { tags: [{ name: "CM", color: "#e74c3c", icon: "school" }] }],
    ["fields", { fields: { canceled: true } }],
    ["source", { source: { title: "ALG2", location: "B12" } }],
    ["groupColor", { groupColor: "#ff00ff" }],
  ])(
    "executes UPDATE and updates ctid when %s changes",
    async (field, patch) => {
      const calendar = await calendarFactory().create()
      await repository.saveWithTransaction(
        calendar.id,
        { events: [baseEvent()] },
        async () => undefined,
      )

      const before = await readTuple(calendar.id)
      const mutated = { ...baseEvent(), ...patch }

      await repository.saveWithTransaction(
        calendar.id,
        { events: [mutated] },
        async () => undefined,
      )

      const after = await readTuple(calendar.id)
      expect(after.ctid).not.toBe(before.ctid)

      const storedRows: { events: unknown }[] = await dataSource.query(
        `SELECT "events" FROM "calendar_content" WHERE "calendarId" = $1`,
        [calendar.id],
      )
      expect(
        areCalendarEventsContentEqual(storedRows[0].events, [mutated]),
      ).toBe(true)
      expect(field).toBeTruthy()
    },
  )
})
