import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { SectionList, StyleSheet, View } from "react-native"

import { FilterChipRow, useListPalette } from "@/components/chrome"
import {
  ErrorNotice,
  headerScrollProps,
  listRowPosition,
  ListSectionHeader,
  RootPage,
  StatusView,
  ThemedText,
} from "@/design"
import { recordRecentSearch } from "@/features/search/store"
import { ListGeometry, Spacing } from "@/theme"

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
})
