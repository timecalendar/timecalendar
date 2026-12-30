import { useNavigation } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState, Keyboard, Platform } from "react-native"
import type { SearchBarCommands } from "react-native-screens"

import type { FilterChipItem } from "@/components/chrome"
import { haptics, type ListRowLeading } from "@/design"
import { eventKey } from "@/features/calendar/data"
import {
  countHiddenPastMatches,
  DEFAULT_SEARCH_FILTERS,
  hasContentFilter,
  isUnfiltered,
  NO_SEARCH_FILTERS,
  SEARCH_FILTERS,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  searchDocuments,
  toggleSearchFilter,
  useSearchIndex,
} from "@/features/search/data"
import { recordRecentSearch, useRecentSearches } from "@/features/search/store"
import { useDisplayZone } from "@/features/settings/prefs"
import {
  useWorkspaceActions,
  useWorkspaceNavigation,
  useWorkspaceState,
} from "@/workspace"

export type QuickFilter = "exams" | "withTasks" | "personal"

export type QuickFilterRow = {
  filter: QuickFilter
  key: "exams" | "tasks" | "personal"
  icon: Extract<ListRowLeading, { icon: unknown }>["icon"]
}

const QUICK_FILTERS: readonly QuickFilterRow[] = [
  {
    filter: "exams",
    key: "exams",
    icon: { ios: "graduationcap", android: "school" },
  },
  {
    filter: "withTasks",
    key: "tasks",
    icon: { ios: "checklist", android: "check_box" },
  },
  {
    filter: "personal",
    key: "personal",
    icon: { ios: "person.crop.circle", android: "event" },
  },
]

export type SearchRowItem =
  | { kind: "recent"; key: string; query: string }
  | { kind: "clear"; key: string }
  | { kind: "quick"; key: string; quick: QuickFilterRow }
  | { kind: "hit"; key: string; hit: SearchHit }

export type SearchSectionItem = {
  key: "recent" | "quick" | SearchGroup
  title: string
  footer?: string | undefined
  data: SearchRowItem[]
}

/** The screen's state, derived lists and actions; the screen only composes. */
export function useSearchScreen() {
  const { t } = useTranslation()
  const navigation = useNavigation()
  const workspaceState = useWorkspaceState()
  const workspaceActions = useWorkspaceActions()
  const workspaceNav = useWorkspaceNavigation()
  const searchBar = useRef<SearchBarCommands>(null)
  const displayZone = useDisplayZone()
  const recents = useRecentSearches()
  const [query, setQuery] = useState(() => workspaceState.searchQuery)
  const [lastWorkspaceQuery, setLastWorkspaceQuery] = useState(
    workspaceState.searchQuery,
  )
  if (workspaceState.searchQuery !== lastWorkspaceQuery) {
    setLastWorkspaceQuery(workspaceState.searchQuery)
    setQuery(workspaceState.searchQuery)
  }
  const initialQuery = useRef(workspaceState.searchQuery)
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS)
  const [now, setNow] = useState(() => new Date())
  const [indexNow, setIndexNow] = useState(() => new Date())
  const index = useSearchIndex(indexNow)

  // "Upcoming" is measured against the clock when the page is shown, the app
  // returns, or the query changes — not frozen at mount. Only screen focus and
  // foreground return refresh the index clock so typing never rebuilds it.
  useEffect(
    () =>
      navigation.addListener("focus", () => {
        const current = new Date()
        setNow(current)
        setIndexNow(current)
      }),
    [navigation],
  )
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        const current = new Date()
        setNow(current)
        setIndexNow(current)
      }
    })
    return () => subscription.remove()
  }, [])

  // Restore a query carried across fold/unfold into the native search bar.
  useEffect(() => {
    if (initialQuery.current.length > 0) {
      searchBar.current?.setText(initialQuery.current)
    }
  }, [])

  // Android focuses through `autoFocus`; iOS needs the imperative command once
  // the header has mounted the field.
  useEffect(() => {
    if (Platform.OS !== "ios") return
    const timer = setTimeout(() => searchBar.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [])

  const searching = query.trim().length > 0 || hasContentFilter(filters)
  const request = { query, filters, now, displayZone }
  const results = searching
    ? searchDocuments(index.documents, request)
    : undefined
  // Nothing upcoming matches: say how many past events would, so a student
  // looking for last week's class is one tap from it, not on a dead end.
  const hiddenPast =
    results !== undefined && results.total === 0
      ? countHiddenPastMatches(index.documents, request)
      : 0

  const changeQuery = (text: string) => {
    setQuery(text)
    workspaceActions.setSearchQuery(text)
    setNow(new Date())
  }

  const chips: FilterChipItem[] = [
    {
      label: t("search.filter.all"),
      selected: isUnfiltered(filters),
      testID: "search-filter-all",
      onPress: () => {
        haptics.selection()
        setFilters(NO_SEARCH_FILTERS)
      },
    },
    ...SEARCH_FILTERS.map((filter) => ({
      label: t(`search.filter.${filter}`),
      selected: filters[filter],
      testID: `search-filter-${filter}`,
      onPress: () => {
        haptics.selection()
        setFilters((current) => toggleSearchFilter(current, filter))
      },
    })),
  ]

  const idleSections: SearchSectionItem[] = [
    ...(recents.length > 0
      ? [
          {
            key: "recent" as const,
            title: t("search.recent.title"),
            data: [
              ...recents.map((recent) => ({
                kind: "recent" as const,
                key: `recent:${recent}`,
                query: recent,
              })),
              { kind: "clear" as const, key: "clear" },
            ],
          },
        ]
      : []),
    {
      key: "quick",
      title: t("search.quick.title"),
      data: QUICK_FILTERS.map((quick) => ({
        kind: "quick" as const,
        key: `quick:${quick.key}`,
        quick,
      })),
    },
  ]

  const sections: SearchSectionItem[] = results
    ? results.sections.map((section) => ({
        key: section.group,
        title: t(`search.section.${section.group}`),
        data: section.hits.map((hit) => ({
          kind: "hit" as const,
          key: `${section.group}:${hit.document.source}:${eventKey(hit.document)}`,
          hit,
        })),
      }))
    : idleSections

  return {
    searchBar,
    query,
    index,
    now,
    searching,
    hiddenPast,
    chips,
    sections,
    changeQuery,
    recallQuery: (recent: string) => {
      haptics.selection()
      searchBar.current?.setText(recent)
      changeQuery(recent)
    },
    applyQuickFilter: (filter: QuickFilter) => {
      haptics.selection()
      setFilters({ ...DEFAULT_SEARCH_FILTERS, [filter]: true })
    },
    showPast: () => {
      haptics.selection()
      setFilters((current) => ({ ...current, upcoming: false }))
    },
    openHit: (hit: SearchHit) => {
      if (query.trim().length > 0) recordRecentSearch(query)
      Keyboard.dismiss()
      workspaceNav.openEvent(hit.document)
    },
  }
}

export type SearchScreenController = ReturnType<typeof useSearchScreen>
