import type { TFunction } from "i18next"

import type { StatusViewProps } from "@/design"

/**
 * What the result list shows with no row: the first read of the index, the
 * past matches the "Upcoming" filter hides (with the action to show them),
 * or no result at all.
 */
export function searchEmptyStatus(
  t: TFunction,
  {
    loading,
    hiddenPast,
    onShowPast,
  }: { loading: boolean; hiddenPast: number; onShowPast: () => void },
): StatusViewProps {
  if (loading) {
    return {
      kind: "loading",
      presentation: "section",
      title: t("search.loading"),
      testID: "search-loading",
    }
  }
  if (hiddenPast > 0) {
    return {
      kind: "empty",
      presentation: "section",
      symbol: { ios: "clock.arrow.circlepath", android: "history" },
      title: t("search.pastHint.title"),
      caption: t("search.pastHint.caption", { count: hiddenPast }),
      action: {
        label: t("search.pastHint.action"),
        accessibilityLabel: t("search.pastHint.action.accessibilityLabel", {
          count: hiddenPast,
        }),
        onPress: onShowPast,
        testID: "search-show-past",
      },
      announcementKey: "pastOnly",
      testID: "search-past-hint",
    }
  }
  return {
    kind: "empty",
    presentation: "section",
    symbol: { ios: "magnifyingglass", android: "search" },
    title: t("search.empty.title"),
    caption: t("search.empty.caption"),
    announcementKey: "noResults",
    testID: "search-no-results",
  }
}
