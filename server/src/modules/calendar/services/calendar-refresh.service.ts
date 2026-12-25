import { Injectable } from "@nestjs/common"
import { findRefreshProblem } from "modules/calendar/helpers/refresh-problem"
import { CalendarRefreshProblem } from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import { CalendarRefreshRepository } from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarFetchClassification } from "modules/fetch/models/calendar-fetch-failure"

@Injectable()
export class CalendarRefreshService {
  constructor(private readonly repository: CalendarRefreshRepository) {}

  recordSuccess(calendarId: string, url: string): Promise<void> {
    return this.repository.recordSuccess(calendarId, url)
  }

  recordFailure(
    calendarId: string,
    url: string,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    return this.repository.recordFailure(calendarId, url, failure)
  }

  /** Only the calendars with a problem, by calendar id. */
  async findProblems(
    calendarIds: string[],
  ): Promise<Map<string, CalendarRefreshProblem>> {
    const now = new Date()
    const evidence = await this.repository.findEvidence(calendarIds, now)
    return new Map(
      [...evidence].flatMap(([calendarId, known]) => {
        const problem = findRefreshProblem(known, now)
        return problem ? [[calendarId, problem] as const] : []
      }),
    )
  }
}
