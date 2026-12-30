import { BadRequestException, Injectable } from "@nestjs/common"
import {
  classifyCalendarSource,
  UNSUPPORTED_CALENDAR_URL,
} from "modules/fetch/calendar-source-classifier"
import { InjectStrategies } from "modules/fetch/decorators/inject-strategies"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import { FetchContext } from "modules/fetch/models/fetch-context"
import genericStrategy from "modules/fetch/strategies/generic-strategy"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"
import { recordLinkRefusal } from "modules/shared/http/link-refusal"

@Injectable()
export class FetchService {
  private readonly strategies: SchoolStrategy[]

  constructor(@InjectStrategies() strategies: SchoolStrategy[]) {
    this.strategies = [genericStrategy, ...strategies]
  }

  /**
   * The address says who wrote the calendar. The school chosen by the student
   * is only used when no school has this address, because it is often another
   * one.
   */
  private getStrategy(school: string | null, calendarSource: CalendarSource) {
    return (
      this.strategies.find((strategy) =>
        strategy.isMatchingUrl(calendarSource),
      ) ?? this.strategies.find((strategy) => strategy.isMatchingSchool(school))
    )
  }

  private transformUrl(
    url: string,
    school: string | null,
    schoolStrategy: SchoolStrategy | undefined,
  ) {
    // A calendar that matched no school strategy runs through every registered
    // school's renamers after the generic strategy. Registering a strategy for a
    // school therefore turns the other school renamers off for it — see
    // univlyon1-strategy.ts, where that was a real behaviour change.
    const strategiesUsedToTransformUrl = !schoolStrategy
      ? this.strategies
      : schoolStrategy === genericStrategy ||
          schoolStrategy.options.inheritGenericUrlRenamers === false
        ? [schoolStrategy]
        : [genericStrategy, schoolStrategy]

    return strategiesUsedToTransformUrl.reduce(
      (acc, strategy) => strategy.transformUrl(acc, school),
      url,
    )
  }

  /**
   * Minimum number of minutes between two upstream fetches of this calendar,
   * as declared by the strategy the calendar resolves to.
   */
  getMinSyncIntervalMinutes(
    calendarSource: CalendarSource,
    school: string | null,
  ) {
    const strategy = this.getStrategy(school, calendarSource) ?? genericStrategy
    return strategy.options.minSyncIntervalMinutes
  }

  async fetchEvents(
    calendarSource: CalendarSource,
    school: string | null,
    debugObject?: Record<string, any>,
    context: FetchContext = {},
  ) {
    const { url } = calendarSource

    const classification = classifyCalendarSource(url)
    if (!classification.accepted) {
      if (classification.reason === "unsupported-scheme")
        recordLinkRefusal("unsupported_scheme")
      if (classification.reason === "login-code")
        recordLinkRefusal("login_code")
      throw new BadRequestException(UNSUPPORTED_CALENDAR_URL)
    }

    const schoolStrategy = this.getStrategy(school, calendarSource)
    const transformedUrl = this.transformUrl(url, school, schoolStrategy)
    const strategy = schoolStrategy || genericStrategy

    if (debugObject) {
      debugObject.transformedUrl = transformedUrl
      debugObject.strategy = schoolStrategy?.options.school || null
    }

    // A student can choose a school and give the link of another server. The
    // rules of the school, its time zone included, would misread it.
    const isElsewhere =
      strategy.options.match !== undefined &&
      !strategy.isMatchingUrl(calendarSource)
    const readingStrategy = isElsewhere ? genericStrategy : strategy
    const rawEvents = await readingStrategy.fetchEvents(transformedUrl, context)
    return readingStrategy.transformEventsAsync(rawEvents)
  }
}
