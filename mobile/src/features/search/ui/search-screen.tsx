import { router, Stack, useNavigation } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AppState,
  Keyboard,
  Platform,
  SectionList,
  StyleSheet,
  View,
} from "react-native"
import type { SearchBarCommands } from "react-native-screens"

import { FilterChipRow, useListPalette } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListRow,
  type ListRowLeading,
  type ListRowPosition,
  listRowPosition,
  ListSectionHeader,
  RootPage,
  StatusView,
  ThemedText,
} from "@/design"
import { eventRoute, resolveLocale } from "@/features/calendar/data"
import {
  DEFAULT_SEARCH_FILTERS,
  hasContentFilter,
  isUnfiltered,
  NO_SEARCH_FILTERS,
  SEARCH_FILTERS,
  type SearchFilter,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  searchDocuments,
  toggleSearchFilter,
  useSearchIndex,
} from "@/features/search/data"
import {
  clearRecentSearches,
  recordRecentSearch,
  useRecentSearches,
} from "@/features/search/store"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { ListGeometry, Radii, Spacing } from "@/theme"

import { resultRowModel } from "./result-row-model"

type QuickFilter = "exams" | "withTasks" | "personal"

const QUICK_FILTERS: readonly {
  filter: QuickFilter
  key: "exams" | "tasks" | "personal"
  icon: Extract<ListRowLeading, { icon: unknown }>["icon"]
}[] = [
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

type Row =
  | { kind: "recent"; key: string; query: string }
  | { kind: "clear"; key: string }
  | { kind: "quick"; key: string; quick: (typeof QUICK_FILTERS)[number] }
  | { kind: "hit"; key: string; hit: SearchHit }

type Section = {
  key: "recent" | "quick" | SearchGroup
  title: string
  footer?: string | undefined
  data: Row[]
}

// The leading accent: the event's own color (user data, not a theme token), as
// the calendar draws it on event tiles.
const ACCENT_WIDTH = Spacing.one
const ACCENT_HEIGHT = Spacing.five

export function SearchScreen() {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const navigation = useNavigation()
  const searchBar = useRef<SearchBarCommands>(null)
  const index = useSearchIndex()
  const recents = useRecentSearches()
  const [query, setQuery] = useState("")
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS)
  const [now, setNow] = useState(() => new Date())

  // "Upcoming" is measured against the clock when the page is shown, the app
  // returns, or the query changes — not frozen at mount.
  useEffect(
    () => navigation.addListener("focus", () => setNow(new Date())),
    [navigation],
  )
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(new Date())
    })
    return () => subscription.remove()
  }, [])

  // Android focuses through `autoFocus`; iOS needs the imperative command once
  // the header has mounted the field.
  useEffect(() => {
    if (Platform.OS !== "ios") return
    const timer = setTimeout(() => searchBar.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [])

  const searching = query.trim().length > 0 || hasContentFilter(filters)
  const results = searching
    ? searchDocuments(index.documents, { query, filters, now })
    : undefined

  const changeQuery = (text: string) => {
    setQuery(text)
    setNow(new Date())
  }

  const recallQuery = (recent: string) => {
    haptics.selection()
    searchBar.current?.setText(recent)
    changeQuery(recent)
  }

  const applyQuickFilter = (filter: QuickFilter) => {
    haptics.selection()
    setFilters({ ...DEFAULT_SEARCH_FILTERS, [filter]: true })
  }

  const openHit = (hit: SearchHit) => {
    if (query.trim().length > 0) recordRecentSearch(query)
    Keyboard.dismiss()
    router.push(eventRoute(hit.document.uid))
  }

  const chips = [
    {
      label: t("search.filter.all"),
      selected: isUnfiltered(filters),
      testID: "search-filter-all",
      onPress: () => {
        haptics.selection()
        setFilters(NO_SEARCH_FILTERS)
      },
    },
    ...SEARCH_FILTERS.map((filter: SearchFilter) => ({
      label: t(`search.filter.${filter}`),
      selected: filters[filter],
      testID: `search-filter-${filter}`,
      onPress: () => {
        haptics.selection()
        setFilters((current) => toggleSearchFilter(current, filter))
      },
    })),
  ]

  const sections: Section[] = results
    ? results.sections.map((section) => ({
        key: section.group,
        title: t(`search.section.${section.group}`),
        data: section.hits.map((hit) => ({
          kind: "hit" as const,
          key: `${section.group}:${hit.document.source}:${hit.document.uid}`,
          hit,
        })),
      }))
    : [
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
          key: "quick" as const,
          title: t("search.quick.title"),
          footer: t("search.quick.footer"),
          data: QUICK_FILTERS.map((quick) => ({
            kind: "quick" as const,
            key: `quick:${quick.key}`,
            quick,
          })),
        },
      ]

  const hasRows = sections.length > 0
  const rowContext = { t, locale, zone, now, uses24HourClock }

  const renderRow = (row: Row, position: ListRowPosition) => {
    switch (row.kind) {
      case "recent":
        return (
          <ListRow
            label={row.query}
            leading={{
              icon: { ios: "clock.arrow.circlepath", android: "history" },
            }}
            position={position}
            hint={t("search.recent.hint")}
            onPress={() => recallQuery(row.query)}
            testID={`search-recent-${row.query}`}
          />
        )
      case "clear":
        return (
          <ListRow
            label={t("search.recent.clear")}
            destructive
            position={position}
            onPress={() => {
              haptics.selection()
              clearRecentSearches()
            }}
            testID="search-recent-clear"
          />
        )
      case "quick":
        return (
          <ListRow
            label={t(`search.quick.${row.quick.key}`)}
            subtitle={t(`search.quick.${row.quick.key}.caption`)}
            leading={{ icon: row.quick.icon }}
            trailing="chevron"
            position={position}
            hint={t("search.quick.hint")}
            onPress={() => applyQuickFilter(row.quick.filter)}
            testID={`search-quick-${row.quick.key}`}
          />
        )
      case "hit": {
        const model = resultRowModel(row.hit, rowContext)
        return (
          <ListRow
            label={model.label}
            subtitle={model.subtitle}
            details={model.details}
            value={model.value}
            overline={model.overline}
            highlights={model.highlights}
            leading={{
              element: <EventAccent color={row.hit.document.color} />,
              width: ACCENT_WIDTH,
            }}
            position={position}
            hint={t("search.result.hint")}
            onPress={() => openHit(row.hit)}
            testID={`search-result-${row.hit.document.uid}`}
          />
        )
      }
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t("search.title") }} />
      <Stack.SearchBar
        ref={searchBar}
        autoFocus
        autoCapitalize="none"
        hideWhenScrolling={false}
        obscureBackground={false}
        placeholder={t("search.placeholder")}
        onChangeText={(event) => changeQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => changeQuery("")}
        onClose={() => changeQuery("")}
        onSearchButtonPress={(event) =>
          recordRecentSearch(event.nativeEvent.text)
        }
      />
      <RootPage
        surface="grouped"
        scrollsUnderHeader={hasRows}
        testID="search-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) => (
          <SectionList<Row, Section>
            testID="search-results"
            {...headerScrollProps(hasRows)}
            sections={sections}
            keyExtractor={(row) => row.key}
            stickySectionHeadersEnabled={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[laneStyle, styles.content]}
            ListHeaderComponent={
              <View style={styles.header}>
                <FilterChipRow
                  chips={chips}
                  accessibilityLabel={t("search.filters.accessibilityLabel")}
                  contentInset={0}
                  testID="search-filters"
                />
                {index.error ? (
                  <ErrorNotice
                    compact
                    testID="search-error"
                    message={t("search.error")}
                  />
                ) : null}
              </View>
            }
            ListEmptyComponent={
              searching && !index.ready ? (
                <StatusView
                  kind="loading"
                  presentation="section"
                  title={t("search.loading")}
                  testID="search-loading"
                />
              ) : (
                <StatusView
                  kind="empty"
                  presentation="section"
                  symbol={{ ios: "magnifyingglass", android: "search" }}
                  title={t("search.empty.title")}
                  caption={t("search.empty.caption")}
                  announcementKey="noResults"
                  testID="search-no-results"
                />
              )
            }
            renderSectionHeader={({ section }) => (
              <SectionHeader
                title={section.title}
                first={section === sections[0]}
                testID={`search-section-${section.key}`}
              />
            )}
            renderSectionFooter={({ section }) =>
              section.footer ? (
                <ThemedText
                  type="footnote"
                  tone="secondary"
                  style={styles.footer}
                  testID={`search-section-${section.key}-footer`}
                >
                  {section.footer}
                </ThemedText>
              ) : null
            }
            renderItem={({ item, index: rowIndex, section }) =>
              renderRow(item, listRowPosition(rowIndex, section.data.length))
            }
          />
        )}
      </RootPage>
    </>
  )
}

function SectionHeader({
  title,
  first,
  testID,
}: {
  title: string
  first: boolean
  testID: string
}) {
  const palette = useListPalette()
  return (
    <View
      style={[
        { backgroundColor: palette.canvas },
        first ? undefined : styles.sectionGap,
      ]}
    >
      <ListSectionHeader title={title} testID={testID} />
    </View>
  )
}

function EventAccent({ color }: { color: string }) {
  return (
    <View
      testID="search-result-accent"
      style={[styles.accent, { backgroundColor: color }]}
    />
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  sectionGap: { paddingTop: Spacing.four },
  footer: {
    marginTop: Spacing.two,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  },
  accent: {
    width: ACCENT_WIDTH,
    height: ACCENT_HEIGHT,
    borderRadius: Radii.pill,
  },
})
