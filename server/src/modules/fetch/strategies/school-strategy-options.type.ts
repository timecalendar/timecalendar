import { Fetcher } from "modules/fetch/fetchers/fetcher"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import { EventTransformPipe } from "modules/fetch/pipes/event-transform-pipe"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { UrlRenamer } from "modules/fetch/renamers/url-renamer"

export type MatcherFn = (data: { source: CalendarSource }) => boolean

export interface SchoolStrategyOptions {
  /**
   * School code
   */
  school: string

  /**
   * URL renamers to apply to the URL.
   */
  urlRenamers: (
    | UrlRenamer
    | { renamer: UrlRenamer; onlyThisSchool?: boolean }
  )[]

  /**
   * If true, the strategy will inherit the generic URL renamers.
   */
  inheritGenericUrlRenamers?: boolean

  /**
   * Fetcher to use for this strategy.
   */
  fetcher: Fetcher

  /**
   * Match the source to the strategy.
   * If not provided, the strategy will be used only when the user has manually selected
   * the correct school
   *
   * If a string or a RegExp is provided, it will be matched against the URL.
   */
  match?: (MatcherFn | string | RegExp)[]

  /**
   * Transformers to apply to the events.
   */
  eventPipes: EventTransformPipe[]

  /**
   * Reads the events that come from this school's own address. Not used when
   * only the school code matches: a student can choose this school and give the
   * link of a personal calendar, whose events have another shape.
   */
  reader?: SchoolReader

  /**
   * Minimum number of minutes between two upstream fetches of the same calendar.
   * Some universities ask us to limit how often we hit their servers: raise it
   * for them. Defaults to DEFAULT_MIN_SYNC_INTERVAL_MINUTES.
   */
  minSyncIntervalMinutes: number
}
