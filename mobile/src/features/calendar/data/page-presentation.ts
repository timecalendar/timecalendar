import type { TFunction } from "i18next"

import type { EventAppearanceScheme } from "@/theme"

import { projectCalendarAccessibilityEntries } from "./accessibility-projection"
import { type AllDayTileV1, bucketAllDayTiles } from "./all-day-presentation"
import type { PageStatus } from "./calendar-window-store"
import { dayKeyToDate, shiftDayKey } from "./day-key"
import { eventKey } from "./event-date"
import { eventStateLabel } from "./event-state-label"
import {
  type AppLocale,
  formatDayHeaderParts,
  formatEventDateRange,
  formatNarrowWeekday,
  formatTimeRange,
} from "./format"
import { createLruCache, type LruCache } from "./lru-cache"
import {
  pageColumns,
  type PageIndex,
  type PageKey,
  pageKey,
  type PageSpace,
} from "./page-index"
import {
  bucketTimedTiles,
  type CalendarTimelinePageV1,
  type TimedTileV1,
  type TimelineChecklistProgressV1,
  timelineColumnTiles,
} from "./timeline-presentation"
import type { CalendarEvent } from "./types"

export const PAGE_PRESENTATION_CACHE_SIZE = 16

export interface PageTileV1 extends TimedTileV1 {
  timeLabel: string
  accessibilityLabel: string
  /** Position in the page's chronological accessibility order. */
  accessibilityOrder: number
}

export interface PageAllDayTileV1 extends AllDayTileV1 {
  accessibilityLabel: string
}

export interface DayHeaderLabelsV1 {
  weekday: string
  dayOfMonth: string
  narrowWeekday: string
  /** The date header's accessibility label, without the "today" suffix. */
  label: string
}

export interface PageColumnV1 {
  version: 1
  key: string
  date: Date
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6
  isWeekend: boolean
  header: DayHeaderLabelsV1
  tiles: readonly PageTileV1[]
  /** The day's all-day lane, sorted; empty when the day has none. */
  allDayTiles: readonly PageAllDayTileV1[]
}

/** Everything a page renders that does not depend on zoom, built once and frozen. */
export interface PagePresentationV1 {
  version: 1
  pageKey: PageKey
  status: PageStatus
  columns: readonly PageColumnV1[]
  accessibilityOrder: readonly PageTileV1[]
}

export interface PagePresentationEnvironment {
  locale: AppLocale
  displayZone: string
  showWeekends: boolean
  scheme: EventAppearanceScheme
  increasedContrast: boolean
  localizedNoTitle: string
  /** The device clock preference; `false` formats tile times on a 12-hour clock. */
  uses24HourClock?: boolean | null
  t: TFunction
}

interface PageFormatters {
  header(date: Date, key: string): DayHeaderLabelsV1
  timeRange(startsAt: Date, endsAt: Date): string
  dateRange(startsAt: Date, endsAt: Date, allDay: boolean): string
}

const FORMATTER_MEMO_SIZE = 512
const formatterCache = createLruCache<string, PageFormatters>(8)

function pageFormatters(
  locale: AppLocale,
  zone: string,
  uses24HourClock: boolean | null,
): PageFormatters {
  return formatterCache.getOrCreate(
    `${locale}|${zone}|${uses24HourClock}`,
    () => {
      const headers = createLruCache<string, DayHeaderLabelsV1>(
        FORMATTER_MEMO_SIZE,
      )
      const times = createLruCache<string, string>(FORMATTER_MEMO_SIZE)
      const dates = createLruCache<string, string>(FORMATTER_MEMO_SIZE)
      return {
        header: (date, key) =>
          headers.getOrCreate(key, () => {
            const parts = formatDayHeaderParts(date, locale, zone)
            return Object.freeze({
              ...parts,
              narrowWeekday: formatNarrowWeekday(date, locale, zone),
              label: `${parts.weekday} ${parts.dayOfMonth}`,
            })
          }),
        timeRange: (startsAt, endsAt) =>
          times.getOrCreate(`${startsAt.getTime()}:${endsAt.getTime()}`, () =>
            formatTimeRange(startsAt, endsAt, locale, zone, uses24HourClock),
          ),
        dateRange: (startsAt, endsAt, allDay) =>
          dates.getOrCreate(
            `${allDay}:${startsAt.getTime()}:${endsAt.getTime()}`,
            () =>
              formatEventDateRange(
                startsAt,
                endsAt,
                locale,
                allDay,
                zone,
                uses24HourClock,
              ),
          ),
      }
    },
  )
}

function tileAccessibilityLabel(
  tile: Pick<
    TimedTileV1,
    "title" | "location" | "checklist" | "canceled" | "repeats"
  >,
  time: string,
  t: TFunction,
): string {
  const progress = eventStateLabel(t, tile.checklist, tile.repeats)
  const label = t(
    progress === undefined
      ? "calendar.event.label"
      : "calendar.event.labelWithProgress",
    {
      title: tile.title,
      time,
      location: tile.location ?? "",
      progress,
    },
  )
  return tile.canceled ? `${t("home.agenda.canceled")}, ${label}` : label
}

// The time part of an all-day tile's label: "All day" for a one-day date-only
// event (plus its day on a multi-column page, where the lane alone does not say
// which day it sits on), plus the date range for a multi-day one; the full
// date-time range for a timed event of the all-day lane.
function allDayTime(
  tile: AllDayTileV1,
  formatters: PageFormatters,
  t: TFunction,
  dayLabel: string | undefined,
): string {
  if (tile.kind === "timed") {
    return formatters.dateRange(tile.startsAt, tile.endsAt, false)
  }
  const allDay = t("calendar.allDay")
  if (tile.spanDays > 1)
    return `${allDay}, ${formatters.dateRange(tile.startsAt, tile.endsAt, true)}`
  return dayLabel === undefined ? allDay : `${allDay}, ${dayLabel}`
}

// A page reads its whole chunk (four weeks); bucketing every row of it for one
// page's few columns would classify and format ~4× the events it can show. Only
// rows touching the page's own days are bucketed: timed events by instant
// (an overnight event starting the day before still has a tile here), date-only
// events by floating civil day.
function eventsOnColumns(
  events: readonly CalendarEvent[],
  columns: readonly { key: string }[],
  environment: PagePresentationEnvironment,
): readonly CalendarEvent[] {
  const first = columns[0]
  const last = columns[columns.length - 1]
  if (first === undefined || last === undefined) return []
  const fromDay = first.key
  const toDay = shiftDayKey(last.key, 1)
  const from = dayKeyToDate(fromDay, environment.displayZone).getTime()
  const to = dayKeyToDate(toDay, environment.displayZone).getTime()
  return events.filter((event) => {
    if (event.kind === "date-only") {
      return event.startDay < toDay && event.endDay > fromDay
    }
    const start = event.startsAt.getTime()
    const end = event.endsAt.getTime()
    return start === end
      ? start >= from && start < to
      : start < to && end > from
  })
}

/** What a page draws of its chunk: the events of its days, each with its tasks. */
export interface PageRows {
  events: readonly CalendarEvent[]
  checklists: readonly (TimelineChecklistProgressV1 | undefined)[]
}

/** Every row that `buildPagePresentation` reads for this page. */
export function pageRows(input: {
  space: PageSpace
  index: PageIndex
  events: readonly CalendarEvent[]
  checklist: ReadonlyMap<string, TimelineChecklistProgressV1>
  environment: PagePresentationEnvironment
}): PageRows {
  const { environment } = input
  const events = eventsOnColumns(
    input.events,
    pageColumns(
      input.space,
      input.index,
      environment.displayZone,
      environment.showWeekends,
    ),
    environment,
  )
  return {
    events,
    checklists: events.map(({ identity }) =>
      input.checklist.get(eventKey(identity)),
    ),
  }
}

export function buildPagePresentation(input: {
  space: PageSpace
  index: PageIndex
  status: PageStatus
  events: readonly CalendarEvent[]
  checklist: ReadonlyMap<string, TimelineChecklistProgressV1>
  environment: PagePresentationEnvironment
}): PagePresentationV1 {
  const { environment } = input
  const formatters = pageFormatters(
    environment.locale,
    environment.displayZone,
    environment.uses24HourClock ?? null,
  )
  const columns = pageColumns(
    input.space,
    input.index,
    environment.displayZone,
    environment.showWeekends,
  )
  const tileOptions = {
    displayZone: environment.displayZone,
    checklistProgress: input.checklist,
    localizedNoTitle: environment.localizedNoTitle,
    scheme: environment.scheme,
    increasedContrast: environment.increasedContrast,
  }
  const pageEvents =
    input.status === "ready"
      ? eventsOnColumns(input.events, columns, environment)
      : []
  const tilesByDay = bucketTimedTiles(pageEvents, tileOptions)
  const allDayByDay = bucketAllDayTiles(
    pageEvents,
    columns.map((column) => column.key),
    tileOptions,
  )
  const key = pageKey(input.space, input.index)
  const placed: CalendarTimelinePageV1 = {
    version: 1,
    direction: 0,
    key,
    columns: columns.map((column) => ({
      version: 1,
      key: column.key,
      date: column.date,
      weekday: column.weekday,
      isWeekend: column.isWeekend,
      tiles: timelineColumnTiles(tilesByDay, column.key),
    })),
  }
  const order = new Map(
    projectCalendarAccessibilityEntries(placed).map((entry, position) => [
      entry.tile,
      position,
    ]),
  )
  const accessibilityOrder: PageTileV1[] = []
  const multiColumn = placed.columns.length > 1
  const pageColumnsV1 = placed.columns.map((column): PageColumnV1 => {
    const header = formatters.header(column.date, column.key)
    const tiles = column.tiles.map((tile): PageTileV1 => {
      const timeLabel = formatters.timeRange(tile.startsAt, tile.endsAt)
      const pageTile: PageTileV1 = Object.freeze({
        ...tile,
        identity: Object.freeze(tile.identity),
        appearance: Object.freeze(tile.appearance),
        checklist:
          tile.checklist === undefined
            ? undefined
            : Object.freeze(tile.checklist),
        timeLabel,
        accessibilityLabel: tileAccessibilityLabel(
          tile,
          timeLabel,
          environment.t,
        ),
        accessibilityOrder: order.get(tile) as number,
      })
      accessibilityOrder[pageTile.accessibilityOrder] = pageTile
      return pageTile
    })
    return Object.freeze({
      version: 1,
      key: column.key,
      date: column.date,
      weekday: column.weekday,
      isWeekend: column.isWeekend,
      header,
      tiles: Object.freeze(tiles),
      allDayTiles: Object.freeze(
        (allDayByDay.get(column.key) ?? []).map((tile): PageAllDayTileV1 =>
          Object.freeze({
            ...tile,
            identity: Object.freeze(tile.identity),
            appearance: Object.freeze(tile.appearance),
            checklist:
              tile.checklist === undefined
                ? undefined
                : Object.freeze(tile.checklist),
            accessibilityLabel: tileAccessibilityLabel(
              tile,
              allDayTime(
                tile,
                formatters,
                environment.t,
                multiColumn && !tile.continuesBefore && !tile.continuesAfter
                  ? header.label
                  : undefined,
              ),
              environment.t,
            ),
          }),
        ),
      ),
    })
  })
  return Object.freeze({
    version: 1,
    pageKey: key,
    status: input.status,
    columns: Object.freeze(pageColumnsV1),
    accessibilityOrder: Object.freeze(accessibilityOrder),
  })
}

/**
 * The cache identity of a page presentation: the page, the filter revision and every
 * environment value the labels depend on. Its rows are not here: see `CachedPage`.
 */
export function pagePresentationCacheKey(input: {
  pageKey: PageKey
  status: PageStatus
  filterRevision: number
  /** The visible-calendar set's revision: hiding a calendar changes the page. */
  calendarsRevision?: number
  environment: Omit<PagePresentationEnvironment, "t">
}): string {
  const { environment } = input
  return [
    input.pageKey,
    input.status,
    input.filterRevision,
    input.calendarsRevision ?? 0,
    environment.locale,
    environment.displayZone,
    environment.showWeekends ? "7" : "5",
    environment.scheme,
    environment.increasedContrast ? "hc" : "nc",
    environment.localizedNoTitle,
    environment.uses24HourClock === false ? "12h" : "24h",
  ].join("|")
}

/** A page, the rows it was built from, and the last read of its chunk that gave them. */
export interface CachedPage {
  rowsRevision: number
  rows: PageRows
  presentation: PagePresentationV1
}

export type PagePresentationCache = LruCache<string, { page?: CachedPage }>

export function createPagePresentationCache(
  capacity: number = PAGE_PRESENTATION_CACHE_SIZE,
): PagePresentationCache {
  return createLruCache(capacity)
}
