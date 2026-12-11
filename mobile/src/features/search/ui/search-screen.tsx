import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { SectionList, StyleSheet, View } from "react-native"

import { FilterChipRow } from "@/components/chrome"
import {
  ErrorNotice,
  headerScrollProps,
  listRowPosition,
  ListSectionFooter,
  ListSectionHeader,
  RootPage,
  StatusView,
} from "@/design"
import { recordRecentSearch } from "@/features/search/store"
import { PageRhythm, Spacing } from "@/theme"

import { searchEmptyStatus } from "./search-empty-state"
import { SearchRow } from "./search-row"
import {
  type SearchRowItem,
  type SearchSectionItem,
  useSearchScreen,
} from "./use-search-screen"

// Instant offline search: the native header search field, filter chips, and
// one grouped list that shows recent searches and quick filters before a
// query, then the ranked results grouped upcoming / past / in your tasks.
export function SearchScreen() {
  const { t } = useTranslation()
  const {
    searchBar,
    index,
    now,
    searching,
    hiddenPast,
    chips,
    sections,
    changeQuery,
    recallQuery,
    applyQuickFilter,
    showPast,
    openHit,
  } = useSearchScreen()
  const hasRows = sections.length > 0
  const rowActions = { recallQuery, applyQuickFilter, openHit, now }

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
          <SectionList<SearchRowItem, SearchSectionItem>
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
              <StatusView
                {...searchEmptyStatus(t, {
                  loading: searching && !index.ready,
                  hiddenPast,
                  onShowPast: showPast,
                })}
              />
            }
            renderSectionHeader={({ section }) => (
              <ListSectionHeader
                separated={section !== sections[0]}
                title={section.title}
                testID={`search-section-${section.key}`}
              />
            )}
            renderSectionFooter={({ section }) =>
              section.footer ? (
                <ListSectionFooter
                  text={section.footer}
                  testID={`search-section-${section.key}-footer`}
                />
              ) : null
            }
            renderItem={({ item, index, section }) => (
              <SearchRow
                row={item}
                position={listRowPosition(index, section.data.length)}
                actions={rowActions}
              />
            )}
          />
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    // The filter chips act as the search field's scope bar, so they sit
    // closer to it than a page's first block would.
    paddingTop: Spacing.two,
    paddingBottom: PageRhythm.contentBottom,
  },
  header: { gap: Spacing.three, marginBottom: PageRhythm.sectionGap },
})
