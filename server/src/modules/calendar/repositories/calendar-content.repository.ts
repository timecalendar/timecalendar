import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import {
  CalendarContent,
  reviveCalendarEvents,
} from "modules/calendar/models/calendar-content.entity"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { idToEntity } from "modules/shared/utils/typeorm/id-to-entity"
import { DeepPartial, EntityManager, Repository } from "typeorm"

const toJsonComparable = (value: unknown): unknown =>
  value instanceof Date
    ? Number.isNaN(value.getTime())
      ? null
      : value.toISOString()
    : value

const areJsonValuesEqual = (a: unknown, b: unknown): boolean => {
  const left = toJsonComparable(a)
  const right = toJsonComparable(b)
  if (left === right) return true
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false
  }
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false
    for (let i = 0; i < left.length; i++) {
      if (!areJsonValuesEqual(left[i], right[i])) return false
    }
    return true
  }
  if (Array.isArray(right)) return false

  const leftObj = left as Record<string, unknown>
  const rightObj = right as Record<string, unknown>

  for (const key in leftObj) {
    if (!Object.prototype.hasOwnProperty.call(leftObj, key)) continue
    const lVal = leftObj[key]
    if (lVal === undefined) continue
    if (!areJsonValuesEqual(lVal, rightObj[key])) return false
  }
  for (const key in rightObj) {
    if (!Object.prototype.hasOwnProperty.call(rightObj, key)) continue
    const rVal = rightObj[key]
    if (rVal === undefined) continue
    if (leftObj[key] === undefined) return false
  }
  return true
}

const areEventObjectsEqual = (stored: unknown, incoming: unknown): boolean => {
  if (
    stored === null ||
    incoming === null ||
    typeof stored !== "object" ||
    typeof incoming !== "object" ||
    Array.isArray(stored) ||
    Array.isArray(incoming)
  ) {
    return false
  }
  const leftObj = stored as Record<string, unknown>
  const rightObj = incoming as Record<string, unknown>

  for (const key in leftObj) {
    if (key === "exportedAt") continue
    if (!Object.prototype.hasOwnProperty.call(leftObj, key)) continue
    const lVal = leftObj[key]
    if (lVal === undefined) continue
    if (!areJsonValuesEqual(lVal, rightObj[key])) return false
  }
  for (const key in rightObj) {
    if (key === "exportedAt") continue
    if (!Object.prototype.hasOwnProperty.call(rightObj, key)) continue
    const rVal = rightObj[key]
    if (rVal === undefined) continue
    if (leftObj[key] === undefined) return false
  }
  return true
}

/**
 * Compares persisted raw JSON events against incoming `CalendarEvent[]`
 * across every rendered and stored property except `exportedAt`.
 */
export const areCalendarEventsContentEqual = (
  existingRaw: unknown,
  incoming: unknown,
): boolean => {
  if (!Array.isArray(existingRaw) || !Array.isArray(incoming)) return false
  const len = existingRaw.length
  if (len !== incoming.length) return false
  for (let i = 0; i < len; i++) {
    if (!areEventObjectsEqual(existingRaw[i], incoming[i])) return false
  }
  return true
}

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
    const incomingEvents = (calendarContent.events ?? []) as CalendarEvent[]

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
      let savedEvents = incomingEvents
      if (existingRow) {
        savedId = existingRow.id
        // Skip the multi-MB JSON rewrite when every event field (excluding
        // `exportedAt`) is identical: avoids WAL/TOAST bloat and preserves
        // `(ctid, xmin)` so downstream read caches stay warm.
        if (areCalendarEventsContentEqual(existingRow.events, incomingEvents)) {
          savedEvents = previousContent!.events
        } else {
          const eventsJson = JSON.stringify(incomingEvents)
          await manager.query(
            `UPDATE "calendar_content"
             SET "events" = $1::json
             WHERE "id" = $2`,
            [eventsJson, existingRow.id],
          )
        }
      } else {
        const eventsJson = JSON.stringify(incomingEvents)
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
        events: savedEvents,
      })
    })
  }

  async findByCalendarId(calendarId: string) {
    return this.repository.findOneBy({
      calendar: idToEntity(calendarId),
    })
  }
}
