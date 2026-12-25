import { useState } from "react"

import {
  type AppLocale,
  formatCompactMonthYear,
  formatMonthYear,
  pageAnchor,
  type PageIndex,
  pageIndexOfInstant,
  type PageSpace,
} from "@/features/calendar/data"
import type { CalendarView } from "@/features/settings/prefs"

/**
 * The page the header names: the settled one, or the one a swipe in flight is
 * landing on. Fast swipes cancel each other's landing, so nothing settles until
 * the last one: a title that waited for it would keep the month the student
 * left. A settled page the pager did not report (Today, a link to a date) and
 * another view or mode (`viewKey`) start from rest.
 */
function usePassingPage(viewKey: string, settledIndex: PageIndex) {
  const atRest = { viewKey, settled: settledIndex, passing: settledIndex }
  const [stored, setStored] = useState(atRest)
  let page = stored
  if (stored.viewKey !== viewKey || stored.settled !== settledIndex) {
    page = atRest
    setStored(atRest)
  }
  return {
    passingIndex: page.passing,
    onPassingPage: (index: PageIndex) =>
      setStored((current) =>
        current.passing === index ? current : { ...current, passing: index },
      ),
    /**
     * The pager settled on `index`. Recorded here, not read back from the next
     * render: a new swipe can report its page before that render, and must not
     * be mistaken for one of the page before.
     */
    onSettledPage: (index: PageIndex) =>
      setStored((current) =>
        current.settled === index && current.passing === index
          ? current
          : { ...current, settled: index, passing: index },
      ),
  }
}

export type HeaderMonth = {
  title: string
  compactTitle: string
  /** The settled page's month: what a screen reader hears, with its day. */
  settledTitle: string
}

/** The month the calendar's header names, kept up to date during fast swipes. */
export function useHeaderMonth({
  view,
  space,
  selectedDate,
  agendaFocusDay,
  displayZone,
  locale,
  commitDate,
}: {
  view: CalendarView
  space: PageSpace
  selectedDate: Date
  agendaFocusDay: Date
  displayZone: string
  locale: AppLocale
  commitDate: (date: Date) => void
}) {
  const { passingIndex, onPassingPage, onSettledPage } = usePassingPage(
    `${view}:${space.mode}`,
    pageIndexOfInstant(space, selectedDate, displayZone),
  )
  // The Agenda names the month of the day it opens on, not a week's Monday.
  const inAgenda = view === "agenda"
  const settledDate = inAgenda ? agendaFocusDay : selectedDate
  const date = inAgenda
    ? agendaFocusDay
    : pageAnchor(space, passingIndex, displayZone)
  return {
    title: formatMonthYear(date, locale, displayZone),
    compactTitle: formatCompactMonthYear(date, locale, displayZone),
    settledTitle: formatMonthYear(settledDate, locale, displayZone),
    onPassingPage,
    onDateCommitted: (committed: Date) => {
      commitDate(committed)
      onSettledPage(pageIndexOfInstant(space, committed, displayZone))
    },
  }
}
