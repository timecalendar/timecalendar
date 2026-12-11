import { Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, SectionList, StyleSheet, View } from "react-native"

import { HeaderToolbar } from "@/components/chrome"
import {
  ColorDot,
  ErrorNotice,
  haptics,
  headerScrollProps,
  ListRow,
  type ListRowPosition,
  listRowPosition,
  ListSectionHeader,
  RootPage,
  StatusView,
  ThemedText,
} from "@/design"
import {
  filterSubjects,
  subjectDisplayTitle,
  type SubjectEntry,
  useDistinctSubjects,
  useSubjectActions,
} from "@/features/subject-customization/data"
import { ColorDotSize, ListGeometry, Spacing, useTheme } from "@/theme"

import { subjectEditorRoute } from "./routes"

type SubjectSection = {
  key: "customized" | "all"
  title: string
  footer: string | undefined
  data: SubjectEntry[]
}

/** Customized subjects first, then the rest — one pass, no empty section. */
function sectionsOf(
  entries: readonly SubjectEntry[],
  labels: { customized: string; all: string; allFooter: string | undefined },
): SubjectSection[] {
  const customized: SubjectEntry[] = []
  const others: SubjectEntry[] = []
  for (const entry of entries)
    (entry.customized ? customized : others).push(entry)
  const sections: SubjectSection[] = []
  if (customized.length > 0)
    sections.push({
      key: "customized",
      title: labels.customized,
      footer: undefined,
      data: customized,
    })
  if (others.length > 0)
    sections.push({
      key: "all",
      title: labels.all,
      footer: customized.length === 0 ? labels.allFooter : undefined,
      data: others,
    })
  return sections
}

// The Subjects manager ("Matières & couleurs"): every course detected in the
// synced calendars, customized ones pinned first, searchable from the native
// header search bar, virtualized (a promo feed can carry a hundred codes). A
// row opens the editor sheet. The overflow menu resets every customization
// after a confirmation.
export function SubjectsScreen() {
  const { t } = useTranslation()
  const { subjects, loaded, error } = useDistinctSubjects()
  const { resetAll, failed } = useSubjectActions()
  const [query, setQuery] = useState("")

  const sections = sectionsOf(filterSubjects(subjects, query), {
    customized: t("subjects.section.customized"),
    all: t("subjects.section.all"),
    allFooter: query === "" ? t("subjects.section.allFooter") : undefined,
  })
  const isEmpty = loaded && subjects.length === 0
  const hasCustomized = subjects.some((entry) => entry.customized)
  const showsList = loaded && error === undefined && !isEmpty

  const confirmResetAll = () => {
    haptics.warning()
    Alert.alert(
      t("subjects.resetAll.title"),
      t("subjects.resetAll.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("subjects.resetAll.confirm"),
          style: "destructive",
          onPress: () => {
            void resetAll().then((ok) =>
              ok ? haptics.success() : haptics.error(),
            )
          },
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: t("subjects.title") }} />
      {showsList ? (
        <>
          {hasCustomized ? (
            <HeaderToolbar
              menu={{
                accessibilityLabel: t("subjects.moreLabel"),
                testID: "subjects-more",
                sections: [
                  {
                    id: "all",
                    actions: [
                      {
                        id: "reset-all",
                        label: t("subjects.resetAll.action"),
                        icon: {
                          ios: "arrow.counterclockwise",
                          android: "history",
                        },
                        destructive: true,
                        onPress: confirmResetAll,
                      },
                    ],
                  },
                ],
              }}
            />
          ) : null}
          <Stack.SearchBar
            autoCapitalize="none"
            hideWhenScrolling={false}
            onCancelButtonPress={() => setQuery("")}
            onChangeText={(event) => setQuery(event.nativeEvent.text)}
            onClose={() => setQuery("")}
            placeholder={t("subjects.searchPlaceholder")}
          />
        </>
      ) : null}
      <RootPage
        surface="grouped"
        scrollsUnderHeader={showsList}
        testID="subjects-layout-owner"
        lane="standard"
      >
        {({ laneStyle }) =>
          showsList ? (
            <SectionList<SubjectEntry, SubjectSection>
              testID="subjects-content"
              {...headerScrollProps(true)}
              sections={sections}
              keyExtractor={(entry) => entry.key}
              stickySectionHeadersEnabled={false}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[laneStyle, styles.content]}
              ListHeaderComponent={
                failed ? (
                  <ErrorNotice
                    message={t("subjects.error")}
                    style={styles.error}
                    testID="subjects-error"
                  />
                ) : undefined
              }
              ListEmptyComponent={
                <StatusView
                  kind="empty"
                  presentation="section"
                  title={t("subjects.noResults")}
                  announcementKey="noResults"
                  symbol={{ ios: "magnifyingglass", android: "search" }}
                  testID="subjects-no-results"
                />
              }
              renderSectionHeader={({ section }) => (
                <View
                  testID={`subjects-${section.key}-section`}
                  style={section === sections[0] ? undefined : styles.gap}
                >
                  <ListSectionHeader title={section.title} />
                </View>
              )}
              renderSectionFooter={({ section }) =>
                section.footer === undefined ? null : (
                  <ThemedText
                    type="footnote"
                    tone="secondary"
                    style={styles.footer}
                    testID={`subjects-${section.key}-section-footer`}
                  >
                    {section.footer}
                  </ThemedText>
                )
              }
              renderItem={({ item, index, section }) => (
                <SubjectRow
                  entry={item}
                  position={listRowPosition(index, section.data.length)}
                />
              )}
            />
          ) : (
            <View style={[laneStyle, styles.state]}>
              {error !== undefined ? (
                <StatusView
                  kind="error"
                  presentation="section"
                  title={t("errors.loadTitle")}
                  caption={t("subjects.loadFailed")}
                  testID="subjects-load-error"
                />
              ) : !loaded ? (
                <StatusView
                  kind="loading"
                  presentation="section"
                  title={t("subjects.loading")}
                  testID="subjects-loading"
                />
              ) : (
                <StatusView
                  kind="empty"
                  presentation="section"
                  title={t("subjects.empty.title")}
                  caption={t("subjects.empty.caption")}
                  symbol={{ ios: "paintpalette", android: "palette" }}
                  testID="subjects-empty"
                />
              )}
            </View>
          )
        }
      </RootPage>
    </>
  )
}

function SubjectRow({
  entry,
  position,
}: {
  entry: SubjectEntry
  position: ListRowPosition
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const renamed = entry.override?.customTitle !== undefined
  return (
    <ListRow
      testID={`subjects-row-${entry.key}`}
      position={position}
      href={subjectEditorRoute(entry.key)}
      trailing="chevron"
      leading={{
        element: (
          <ColorDot
            color={entry.color ?? theme.textSecondary}
            size="large"
            testID={`subjects-row-${entry.key}-dot`}
          />
        ),
        width: ColorDotSize.large,
      }}
      label={subjectDisplayTitle(entry) ?? entry.rawTitle}
      subtitle={renamed ? entry.rawTitle : undefined}
      details={entry.note === undefined ? undefined : [entry.note]}
      value={entry.occurrences === 0 ? t("subjects.row.notSynced") : undefined}
      hint={t("subjects.row.hint")}
    />
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
  },
  state: { flex: 1, paddingTop: Spacing.four },
  gap: { paddingTop: Spacing.four },
  // ListSection's own footer geometry, for the section footer of the list.
  footer: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingTop: Spacing.one + Spacing.half,
  },
  error: { marginBottom: Spacing.three },
})
