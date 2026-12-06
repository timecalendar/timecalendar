import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { CalendarSubject } from "modules/subject/models/calendar-subject.entity"
import { EventSubject } from "modules/subject/models/event-subject.model"
import { Repository } from "typeorm"

@Injectable()
export class CalendarSubjectRepository {
  constructor(
    @InjectRepository(CalendarSubject)
    private readonly repository: Repository<CalendarSubject>,
  ) {}

  async findSubjectsByCalendarIds(
    calendarIds: string[],
  ): Promise<Record<string, EventSubject[]>> {
    if (calendarIds.length === 0) return {}

    const rows: { calendarId: string; subjects: EventSubject[] }[] =
      await this.repository.query(
        `SELECT "calendarId", "subjects"
         FROM "calendar_subject"
         WHERE "calendarId" = ANY($1::uuid[])
           AND "deletedAt" IS NULL`,
        [calendarIds],
      )

    const result: Record<string, EventSubject[]> = {}
    for (let i = 0; i < calendarIds.length; i++) {
      result[calendarIds[i]] = []
    }
    for (let i = 0; i < rows.length; i++) {
      result[rows[i].calendarId] = rows[i].subjects
    }
    return result
  }

  async findSubjects(calendarId: string): Promise<EventSubject[]> {
    const rows: { subjects: EventSubject[] }[] = await this.repository.query(
      `SELECT "subjects"
       FROM "calendar_subject"
       WHERE "calendarId" = $1
         AND "deletedAt" IS NULL
       LIMIT 1`,
      [calendarId],
    )
    return rows.length > 0 ? rows[0].subjects : []
  }

  async updateSubjects(calendarId: string, subjects: EventSubject[]) {
    await this.repository.query(
      `INSERT INTO "calendar_subject" ("calendarId", "subjects")
       VALUES ($1, $2::json)
       ON CONFLICT ("calendarId")
       DO UPDATE SET "subjects" = EXCLUDED."subjects",
                     "deletedAt" = NULL,
                     "updatedAt" = now()`,
      [calendarId, JSON.stringify(subjects)],
    )
  }
}
