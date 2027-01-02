import { NestExpressApplication } from "@nestjs/platform-express"
import { CalendarModule } from "modules/calendar/calendar.module"
import { calendarEventFactory } from "modules/calendar/factories/calendar-event.factory"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import {
  areCalendarEventsContentEqual,
  CalendarContentRepository,
} from "modules/calendar/repositories/calendar-content.repository"
import { CalendarRefreshRepository } from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarService } from "modules/calendar/services/calendar.service"
import { EventType } from "modules/fetch/models/event.model"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("CalendarContentRepository (PostgreSQL)", () => {
  let app: NestExpressApplication
  let repository: CalendarContentRepository
  let calendarService: CalendarService
  let refreshRepository: CalendarRefreshRepository
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({ imports: [CalendarModule] })
    repository = app.get(CalendarContentRepository)
    calendarService = app.get(CalendarService)
    refreshRepository = app.get(CalendarRefreshRepository)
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
    const rows: {
      ctid: string
      xmin: string
      exportedAt: Date | null
      rawJsonExportedAt: string | null
    }[] = await dataSource.query(
      `SELECT ctid::text AS ctid,
              xmin::text AS xmin,
              "exportedAt",
              "events"->0->>'exportedAt' AS "rawJsonExportedAt"
       FROM "calendar_content"
       WHERE "calendarId" = $1`,
      [calendarId],
    )
    return rows[0]
  }

  it("skips rewriting the events JSON column on repeated unchanged syncs while advancing exportedAt everywhere", async () => {
    const initialExportedAt = new Date("2026-09-01T07:00:00.000Z")
    const secondExportedAt = new Date("2026-09-02T12:00:00.000Z")
    const thirdExportedAt = new Date("2026-09-03T15:30:00.000Z")

    const calendar = await calendarFactory().create()
    await repository.saveWithTransaction(
      calendar.id,
      { events: [baseEvent({ exportedAt: initialExportedAt })] },
      async () => undefined,
    )

    const initialTuple = await readTuple(calendar.id)
    expect(initialTuple.exportedAt).toEqual(initialExportedAt)
    expect(initialTuple.rawJsonExportedAt).toBe(initialExportedAt.toISOString())

    let seenPreviousCount = -1
    const inSameTransaction = jest.fn(async (_manager, previousContent) => {
      seenPreviousCount = previousContent?.events.length ?? -1
    })

    const savedSecond = await repository.saveWithTransaction(
      calendar.id,
      { events: [baseEvent({ exportedAt: secondExportedAt })] },
      inSameTransaction,
    )

    expect(inSameTransaction).toHaveBeenCalledTimes(1)
    expect(seenPreviousCount).toBe(1)
    expect(savedSecond.events[0].exportedAt).toEqual(secondExportedAt)

    const secondTuple = await readTuple(calendar.id)
    // `events` JSON blob was NOT rewritten (its embedded exportedAt stays at initialExportedAt),
    // while the lightweight `calendar_content.exportedAt` column advanced.
    expect(secondTuple.rawJsonExportedAt).toBe(initialExportedAt.toISOString())
    expect(secondTuple.exportedAt).toEqual(secondExportedAt)

    // A third unchanged sync advances exportedAt again without rewriting events JSON.
    await repository.saveWithTransaction(
      calendar.id,
      { events: [baseEvent({ exportedAt: thirdExportedAt })] },
      async () => undefined,
    )
    const thirdTuple = await readTuple(calendar.id)
    expect(thirdTuple.rawJsonExportedAt).toBe(initialExportedAt.toISOString())
    expect(thirdTuple.exportedAt).toEqual(thirdExportedAt)

    // Repeating with the same timestamp skips even the lightweight UPDATE.
    await repository.saveWithTransaction(
      calendar.id,
      { events: [baseEvent({ exportedAt: thirdExportedAt })] },
      async () => undefined,
    )
    const sameTsTuple = await readTuple(calendar.id)
    expect(sameTsTuple.ctid).toBe(thirdTuple.ctid)
    expect(sameTsTuple.xmin).toBe(thirdTuple.xmin)

    // Public TypeORM path (`findCalendarsForPublic` / `CalendarHelper.withContentForPublic`)
    const [publicCalendar] = await calendarService.findCalendarsForPublic([
      calendar.token,
    ])
    expect(publicCalendar.events[0].exportedAt).toEqual(thirdExportedAt)

    // Public fast-serialized path (`findCalendarsForPublicSerialized`) for both v1 and legacy routes
    const serializedV1 = await calendarService.findCalendarsForPublicSerialized(
      [calendar.token],
      { withStatuses: true, wantsGzip: false },
    )
    const parsedV1 = JSON.parse(serializedV1.body.toString("utf8"))
    expect(parsedV1.calendars[0].events[0].exportedAt).toBe(
      thirdExportedAt.toISOString(),
    )

    const serializedLegacy =
      await calendarService.findCalendarsForPublicSerialized([calendar.token], {
        withStatuses: false,
        wantsGzip: false,
      })
    const parsedLegacy = JSON.parse(serializedLegacy.body.toString("utf8"))
    expect(parsedLegacy[0].events[0].exportedAt).toBe(
      thirdExportedAt.toISOString(),
    )

    // `CalendarRefreshRepository.recordFailure` fallback reads the latest `exportedAt`
    await refreshRepository.recordFailure(
      { id: calendar.id, url: calendar.url },
      "http_client",
    )
    const refreshRow = await dataSource
      .getRepository(CalendarRefresh)
      .findOneByOrFail({ calendarId: calendar.id })
    expect(refreshRow.workedAt).toEqual(thirdExportedAt)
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
      const mutated = Object.assign(baseEvent(), patch)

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
