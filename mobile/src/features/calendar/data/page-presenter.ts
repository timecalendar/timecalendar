import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  type SubjectOverrideSnapshot,
  useSubjectOverrideSnapshot,
} from "@/features/subject-customization/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import {
  type CalendarWindowSnapshot,
  type PageEventFilter,
  sameCalendarEvents,
  sameChecklistProgress,
  selectPageEvents,
} from "./calendar-window-store"
import type { AppLocale } from "./format"
import { type PageIndex, pageKey, type PageSpace } from "./page-index"
import {
  buildPagePresentation,
  createPagePresentationCache,
  type PagePresentationCache,
  pagePresentationCacheKey,
  type PagePresentationEnvironment,
  type PagePresentationV1,
  type PageRows,
  pageRows,
} from "./page-presentation"
import { chunkOfPage } from "./window-chunks"

/** The frozen presentation of a page, built at most once per cache identity. */
export type PagePresenter = (index: PageIndex) => PagePresentationV1

export interface PagePresenterSource {
  snapshot: CalendarWindowSnapshot
  space: PageSpace
  filter: PageEventFilter
  filterRevision: number
  environment: PagePresentationEnvironment
  cache: PagePresentationCache
  /**
   * False until the subject overrides are read: every page presents as
   * loading so a raw feed title never flashes (and is never cached as ready)
   * before the custom name. Never wedges: the snapshot degrades to ready when
   * its read fails. Omitted means ready.
   */
  subjectsReady?: boolean
}

const NO_CHECKLIST: Parameters<typeof buildPagePresentation>[0]["checklist"] =
  new Map()

function samePageRows(left: PageRows, right: PageRows): boolean {
  if (left === right) return true
  if (!sameCalendarEvents(left.events, right.events)) return false
  if (left.checklists.length !== right.checklists.length) return false
  for (let i = 0; i < left.checklists.length; i += 1) {
    if (!sameChecklistProgress(left.checklists[i], right.checklists[i])) {
      return false
    }
  }
  return true
}

/**
 * The page's presentation from the cache. A page whose chunk was not read again is
 * returned without filtering its rows. After a read, it stays the same page when the
 * whole events of its own days and their tasks are the same, so a change in one week does
 * not build the others of its chunk again. All else it depends on is in its key.
 */
export function presentPage(
  source: PagePresenterSource,
  index: PageIndex,
): PagePresentationV1 {
  const { snapshot, space, environment } = source
  const held = source.subjectsReady === false
  const entry = held
    ? undefined
    : snapshot.chunks.get(chunkOfPage(space, index))
  const status = entry?.status ?? "loading"
  const key = pagePresentationCacheKey({
    pageKey: pageKey(space, index),
    status,
    filterRevision: source.filterRevision,
    calendarsRevision: snapshot.calendarsRevision,
    environment,
  })
  const rowsRevision =
    entry === undefined || entry.status === "loading" ? 0 : entry.revision
  const cached = source.cache.getOrCreate(key, () => ({}))
  if (cached.page?.rowsRevision === rowsRevision)
    return cached.page.presentation

  const { events, checklist } = held
    ? { events: [], checklist: NO_CHECKLIST }
    : selectPageEvents(snapshot, space, index, source.filter)
  const input = { space, index, status, events, checklist, environment }
  const rows = pageRows(input)
  const presentation =
    cached.page && samePageRows(cached.page.rows, rows)
      ? cached.page.presentation
      : buildPagePresentation(input)
  cached.page = { rowsRevision, rows, presentation }
  return presentation
}

interface FilterState {
  key: string
  filter: PageEventFilter
  revision: number
}

type HiddenLists = { uidHiddenEvents: string[]; namedHiddenEvents: string[] }

// The page cache is keyed on the filter revision, so the subject overrides are
// part of the filter identity: editing a subject re-presents the cached pages.
const filterKey = (hidden: HiddenLists, subjects: SubjectOverrideSnapshot) =>
  JSON.stringify([
    hidden.uidHiddenEvents,
    hidden.namedHiddenEvents,
    subjects.signature,
  ])

function filterState(
  hidden: HiddenLists,
  subjects: SubjectOverrideSnapshot,
  revision: number,
): FilterState {
  return {
    key: filterKey(hidden, subjects),
    filter: {
      hiddenUids: new Set(hidden.uidHiddenEvents),
      hiddenNames: new Set(hidden.namedHiddenEvents),
      subjects: subjects.map,
    },
    revision,
  }
}

/** The Calendar screen's page presenter over its window snapshot. */
export function usePagePresenter(input: {
  snapshot: CalendarWindowSnapshot
  space: PageSpace
  locale: AppLocale
  displayZone: string
  showWeekends: boolean
}): PagePresenter {
  const { t } = useTranslation()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  const uses24HourClock = useUses24HourClock()
  const hidden = useHiddenEvents()
  const subjects = useSubjectOverrideSnapshot()
  // React Compiler (app.config `reactCompiler`) memoizes this per `hidden` /
  // `subjects` identity, so the lists are serialized only when they change.
  const currentFilterKey = filterKey(hidden, subjects)
  const [cache] = useState(() => createPagePresentationCache())
  const [filter, setFilter] = useState(() => filterState(hidden, subjects, 0))
  let current = filter
  if (currentFilterKey !== filter.key) {
    current = filterState(hidden, subjects, filter.revision + 1)
    setFilter(current)
  }
  const source: PagePresenterSource = {
    snapshot: input.snapshot,
    space: input.space,
    filter: current.filter,
    filterRevision: current.revision,
    environment: {
      locale: input.locale,
      displayZone: input.displayZone,
      showWeekends: input.showWeekends,
      scheme,
      increasedContrast,
      localizedNoTitle: t("calendar.event.noTitle"),
      uses24HourClock,
      t,
    },
    cache,
    subjectsReady: subjects.ready,
  }
  return (index) => presentPage(source, index)
}
