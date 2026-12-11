import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { haptics, ListRow, type ListRowPosition } from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import { clearRecentSearches } from "@/features/search/store"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Radii, Spacing } from "@/theme"

import { resultRowModel } from "./result-row-model"
import type { SearchRowItem, SearchScreenController } from "./use-search-screen"

// The leading accent: the event's own color (user data, not a theme token), as
// the calendar draws it on event tiles.
const ACCENT_WIDTH = Spacing.one
const ACCENT_HEIGHT = Spacing.five

type RowActions = Pick<
  SearchScreenController,
  "recallQuery" | "applyQuickFilter" | "openHit" | "now"
>

/** One native grouped row: a recent search, a quick filter or a result. */
export function SearchRow({
  row,
  position,
  actions,
}: {
  row: SearchRowItem
  position: ListRowPosition
  actions: RowActions
}) {
  const { t } = useTranslation()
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
          onPress={() => actions.recallQuery(row.query)}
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
          onPress={() => actions.applyQuickFilter(row.quick.filter)}
          testID={`search-quick-${row.quick.key}`}
        />
      )
    case "hit":
      return <ResultRow row={row} position={position} actions={actions} />
  }
}

function ResultRow({
  row,
  position,
  actions,
}: {
  row: Extract<SearchRowItem, { kind: "hit" }>
  position: ListRowPosition
  actions: RowActions
}) {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const model = resultRowModel(row.hit, {
    t,
    locale: resolveLocale(i18n.language),
    zone,
    now: actions.now,
    uses24HourClock,
  })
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
      onPress={() => actions.openHit(row.hit)}
      testID={`search-result-${row.hit.document.uid}`}
    />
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
  accent: {
    width: ACCENT_WIDTH,
    height: ACCENT_HEIGHT,
    borderRadius: Radii.pill,
  },
})
