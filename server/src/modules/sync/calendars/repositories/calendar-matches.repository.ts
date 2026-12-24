import { Injectable } from "@nestjs/common"
import { InjectDataSource } from "@nestjs/typeorm"
import {
  type KnownCalendar,
  loadCalendarsByToken,
  loadLinkedCalendars,
} from "modules/sync/calendars/calendar-links"
import { withoutContent } from "modules/sync/engine/sync-database-error"
import { DataSource } from "typeorm"

@Injectable()
export class CalendarMatchesRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The calendars of the account by subscription, and the others by token. */
  async load(accountId: string, tokens: readonly string[]) {
    const { manager } = this.dataSource
    try {
      const linked = await loadLinkedCalendars(manager, accountId)
      const byToken =
        linked.size === 0
          ? new Map<string, KnownCalendar>()
          : await loadCalendarsByToken(manager, accountId, tokens)
      return { linked, byToken }
    } catch (error) {
      throw withoutContent(error)
    }
  }
}
