import { router, Stack, useLocalSearchParams } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { FlatList, RefreshControl, useWindowDimensions } from "react-native"

import { useHeaderActions } from "@/components/chrome"
import {
  ErrorNotice,
  haptics,
  ListRow,
  ListSectionHeader,
  listRowPosition,
  pageBlockStyle,
  pageContentInsets,
  PageIntro,
  RootPage,
  type StatusAction,
  StatusView,
} from "@/design"
import { useOffersFirstLaunchSignIn } from "@/features/account"
import { useImportDraft } from "@/features/onboarding"
import {
  type SchoolListItem,
  schoolMatches,
  useSchools,
} from "@/features/school-selection/data"
import { useTheme } from "@/theme"

import { SchoolRow } from "./school-row"
import { useStartImport } from "./use-start-import"

const openUnlistedInstitution = () =>
  // The unlisted-institution step (TIM-391): jumping straight to the URL route
  // used to drop the institution entirely, so an unlisted import reached
  // support with no way to place it.
  router.push("/onboarding/institution-name")

function useMissingSchoolAction(): StatusAction {
  const { t } = useTranslation()
  return {
    testID: "onboarding-school-missing",
    label: t("onboarding.school.missing"),
    accessibilityHint: t("onboarding.school.missingHint"),
    onPress: openUnlistedInstitution,
  }
}

/**
 * A new link for a calendar that is already here: its school is known, so its guide
 * opens at once. Going back shows the list, for a student who changed school.
 */
function useOpenGuideOf(
  schoolId: string | undefined,
  schools: readonly SchoolListItem[],
) {
  const startImport = useStartImport()
  const opened = useRef<string>(undefined)
  const school = schools.find(({ id }) => id === schoolId)
  useEffect(() => {
    if (!school || opened.current === school.id) return
    opened.current = school.id
    startImport(school, { hasName: true })
  }, [school, startImport])
}

// Onboarding school step (TIM-134): a grouped list over useSchools() with the
// native header search field, pull-to-refresh, and centered a11y states. The
// way out for an unlisted school sits in its own card ABOVE the list, so it is
// one glance away instead of under two hundred schools.
export default function SchoolPickerScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const { source, missingSubscription, school } = useLocalSearchParams<{
    source?: string
    missingSubscription?: string
    school?: string
  }>()
  const { setMissingSubscriptionId } = useImportDraft()
  useEffect(() => {
    if (missingSubscription) setMissingSubscriptionId(missingSubscription)
  }, [missingSubscription, setMissingSubscriptionId])
  // Opened as the first screen of the onboarding Stack from outside the
  // welcome journey: calendar management's Add, Home's import callout or the
  // Calendar's import prompt. It is then a presented flow, closed (not popped)
  // by a native Close.
  const opensJourneyDirectly =
    source === "calendar-management" ||
    source === "home" ||
    source === "calendar"
  const { height: windowHeight } = useWindowDimensions()
  const { schools, isLoading, isError, isRefetching, refetch } = useSchools()
  useOpenGuideOf(school, schools)
  const [filter, setFilter] = useState("")
  const missingSchool = useMissingSchoolAction()
  const offersSignIn = useOffersFirstLaunchSignIn() && !opensJourneyDirectly

  const visible = useMemo(
    // Accent-insensitive name/code match.
    () => schools.filter((s) => schoolMatches(filter, s)),
    [schools, filter],
  )

  // UIKit gives a nested stack's first screen no back button; Android's
  // native one already walks up to the parent stack.
  const headerActions = useHeaderActions({
    left: opensJourneyDirectly
      ? [
          {
            icon: { ios: "xmark", android: "close" },
            accessibilityLabel: t("onboarding.school.close"),
            testID: "onboarding-school-close",
            platform: "ios",
            onPress: () => router.dismiss(),
          },
        ]
      : [],
  })

  const searching = filter.trim().length > 0
  const loaded = !isLoading && schools.length > 0

  return (
    <>
      <Stack.Screen
        options={{ title: t("onboarding.school.title"), ...headerActions }}
      />
      <Stack.SearchBar
        placeholder={t("onboarding.school.search")}
        autoCapitalize="none"
        // Default placement; "stacked" overlaps the large title on iOS 26.
        hideWhenScrolling={false}
        onChangeText={(event) => setFilter(event.nativeEvent.text)}
        onCancelButtonPress={() => setFilter("")}
        onClose={() => setFilter("")}
      />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        testID="onboarding-school-content"
        lane="standard"
      >
        {(schoolListLayout) => (
          <FlatList
            data={visible}
            keyExtractor={(school) => school.id}
            renderItem={({ item, index }) => (
              <SchoolRow
                school={item}
                position={listRowPosition(index, visible.length)}
              />
            )}
            contentInsetAdjustmentBehavior="automatic"
            // No automaticallyAdjustKeyboardInsets: it sticks content under the
            // header after the keyboard hides (RN #47731).
            alwaysBounceVertical
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              loaded ? (
                <RefreshControl
                  testID="onboarding-school-refresh"
                  refreshing={isRefetching}
                  onRefresh={() => {
                    haptics.selection()
                    refetch()
                  }}
                  tintColor={theme.primary}
                  colors={[theme.primary]}
                  accessibilityLabel={t("onboarding.school.refreshLabel")}
                />
              ) : undefined
            }
            contentContainerStyle={[
              schoolListLayout.laneStyle,
              pageContentInsets("largeTitle"),
              // Upper-third so the open search keyboard never covers the status.
              visible.length === 0 && { paddingTop: windowHeight * 0.15 },
            ]}
            ListHeaderComponent={
              <>
                {isError && schools.length > 0 ? (
                  <ErrorNotice
                    compact
                    style={pageBlockStyle}
                    testID="onboarding-school-cached-error"
                    message={t("onboarding.school.error")}
                    action={{
                      label: t("onboarding.school.retry"),
                      testID: "onboarding-school-retry",
                      onPress: refetch,
                    }}
                  />
                ) : null}
                {loaded && !searching ? (
                  <PageIntro caption={t("onboarding.school.subtitle")} />
                ) : null}
                {/* Shown above any non-empty result, search included: a
                    partial match ("Uni…" listing other universities) must still
                    leave the student a way out when theirs is not among them
                    (G3-M16). */}
                {visible.length > 0 ? (
                  <>
                    <ListRow
                      testID="onboarding-school-missing"
                      label={t("onboarding.school.missing")}
                      subtitle={t("onboarding.school.missingCaption")}
                      hint={t("onboarding.school.missingHint")}
                      leading={{ icon: { ios: "plus", android: "add" } }}
                      position={offersSignIn ? "first" : "single"}
                      trailing="chevron"
                      onPress={openUnlistedInstitution}
                    />
                    {offersSignIn ? (
                      <ListRow
                        testID="onboarding-school-account"
                        label={t("account.session.firstLaunch")}
                        leading={{ icon: { ios: "person", android: "person" } }}
                        position="last"
                        trailing="chevron"
                        onPress={() => router.push("/account")}
                      />
                    ) : null}
                    {/* Separated: the title names the schools below it, so it
                        must not ride on the bottom edge of this card. */}
                    <ListSectionHeader
                      separated
                      title={t("onboarding.school.listHeader")}
                      testID="onboarding-school-list-header"
                    />
                  </>
                ) : null}
              </>
            }
            ListEmptyComponent={
              isLoading ? (
                <StatusView
                  kind="loading"
                  presentation="section"
                  title={t("onboarding.school.loading")}
                />
              ) : isError && schools.length === 0 ? (
                <StatusView
                  kind="error"
                  presentation="section"
                  testID="onboarding-school-error"
                  title={t("errors.loadTitle")}
                  caption={t("onboarding.school.error")}
                  action={{
                    label: t("onboarding.school.retry"),
                    testID: "onboarding-school-retry",
                    onPress: refetch,
                  }}
                />
              ) : searching ? (
                <StatusView
                  kind="empty"
                  presentation="section"
                  testID="onboarding-school-no-results"
                  symbol={{ ios: "magnifyingglass", android: "search" }}
                  title={t("onboarding.school.noResults", {
                    query: filter.trim(),
                  })}
                  announcementKey="noResults"
                  action={missingSchool}
                />
              ) : (
                <StatusView
                  kind="empty"
                  presentation="section"
                  symbol={{ ios: "graduationcap", android: "school" }}
                  title={t("onboarding.school.empty")}
                  announcementKey="empty"
                  action={missingSchool}
                />
              )
            }
          />
        )}
      </RootPage>
    </>
  )
}
