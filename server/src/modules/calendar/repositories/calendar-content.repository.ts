import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import {
  CalendarContent,
  reviveCalendarEvents,
} from "modules/calendar/models/calendar-content.entity"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { idToEntity } from "modules/shared/utils/typeorm/id-to-entity"
import { DeepPartial, EntityManager, Repository } from "typeorm"

@Injectable()
export class CalendarContentRepository {
  constructor(
    @InjectRepository(CalendarContent)
    private readonly repository: Repository<CalendarContent>,
  ) {}

  /** Fast single-query insert for brand-new calendars (no lock, no diff). */
  async insertInitial(
    calendarId: string,
    events: CalendarEvent[],
  ): Promise<void> {
    await this.repository.query(
      `INSERT INTO "calendar_content" ("calendarId", "events")
       VALUES ($1, $2::json)`,
      [calendarId, JSON.stringify(events)],
    )
  }

  // Saves the content and runs `inSameTransaction` in the same transaction, so
  // callers can commit dependent rows (e.g. the CalendarLog change record)
  // atomically with the content they describe. The existing row is read with a
  // pessimistic write lock: two concurrent syncs of the same calendar
  // serialize, so the second one re-diffs against the committed content
  // instead of logging a duplicate change.
  async saveWithTransaction(
    calendarId: string,
    calendarContent: DeepPartial<CalendarContent>,
    inSameTransaction: (
      manager: EntityManager,
      previousContent: CalendarContent | null,
    ) => Promise<void>,
  ) {
    const eventsJson = JSON.stringify(calendarContent.events ?? [])

    return this.repository.manager.transaction(async (manager) => {
      if (typeof manager.query !== "function") {
        const repository = manager.getRepository(CalendarContent)
        const previousContent = await repository
          .createQueryBuilder("content")
          .setLock("pessimistic_write")
          .where("content.calendarId = :calendarId", { calendarId })
          .getOne()
        const saved = await repository.save({
          id: previousContent?.id,
          ...calendarContent,
          calendar: idToEntity<CalendarContent>(calendarId),
        })
        await inSameTransaction(manager, previousContent)
        return saved
      }

      const rows: { id: string; events: unknown }[] = await manager.query(
        `SELECT "id", "events"
         FROM "calendar_content"
         WHERE "calendarId" = $1
         FOR UPDATE`,
        [calendarId],
      )

      const existingRow = rows[0] ?? null
      const previousContent = existingRow
        ? Object.assign(new CalendarContent(), {
            id: existingRow.id,
            calendarId,
            events: reviveCalendarEvents(existingRow.events),
          })
        : null

      let savedId: string
      if (existingRow) {
        await manager.query(
          `UPDATE "calendar_content"
           SET "events" = $1::json
           WHERE "id" = $2`,
          [eventsJson, existingRow.id],
        )
        savedId = existingRow.id
      } else {
        const inserted: { id: string }[] = await manager.query(
          `INSERT INTO "calendar_content" ("calendarId", "events")
           VALUES ($1, $2::json)
           RETURNING "id"`,
          [calendarId, eventsJson],
        )
        savedId = inserted[0].id
      }

      await inSameTransaction(manager, previousContent)

      return Object.assign(new CalendarContent(), {
        id: savedId,
        calendarId,
        events: calendarContent.events as CalendarEvent[],
      })
    })
  }

  async findByCalendarId(calendarId: string) {
    return this.repository.findOneBy({
      calendar: idToEntity(calendarId),
    })
  }
}
