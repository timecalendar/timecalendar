import { router, Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"

import { FloatingAction, useHeaderActions } from "@/components/chrome"
import { ErrorNotice, headerScrollProps, RootPage } from "@/design"
import { Layout, Spacing, useTheme } from "@/theme"

import { HomeImportCallout } from "./home-screen/home-import-callout"
import { HomeScreenStatus } from "./home-screen/home-screen-status"
import { TodaySection } from "./home-screen/today-section"
import { UpcomingSection } from "./home-screen/upcoming-section"
import { useHomeScreenController } from "./home-screen/use-home-screen-controller"
import { WelcomeCard } from "./home-screen/welcome-card"

// The Home tab root under its own native Stack: the OS large title ("Home" /
// "Accueil") collapses into the compact bar as the page scrolls, on the
// inset-grouped canvas. The create idiom is ADR 075's: a trailing iOS bar item,
// an Android M3 FAB, one label and one testID for the pair.
export function HomeScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const home = useHomeScreenController()
  const headerActions = useHeaderActions({
    right: [
      {
        icon: { ios: "magnifyingglass", android: "search" },
        accessibilityLabel: t("search.open"),
        accessibilityHint: t("search.open.hint"),
        testID: "home-search",
        onPress: () => router.push("/search"),
      },
      {
        icon: { ios: "plus", android: "add" },
        accessibilityLabel: t("home.addPersonalEvent"),
        testID: "home-add-personal-event",
        platform: "ios",
        onPress: home.addEvent,
      },
    ],
  })

  return (
    <View style={styles.container}>
      <Stack.Screen options={headerActions} />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        testID="home-responsive-owner"
      >
        {({ laneStyle, metrics }) => (
          <ScrollView
            {...headerScrollProps(true)}
            testID="home-scroll"
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              Platform.OS === "android" && styles.androidContent,
            ]}
            refreshControl={
              <RefreshControl
                testID="home-refresh"
                refreshing={home.isSyncing}
                onRefresh={home.refresh}
                tintColor={theme.primary}
                colors={[theme.primary]}
                accessibilityLabel={t("calendar.sync.refreshingLabel")}
              />
            }
          >
            <View style={[laneStyle, styles.intro]}>
              <WelcomeCard
                now={home.now}
                locale={home.locale}
                displayZone={home.displayZone}
                caption={home.caption}
                greeting={home.greeting}
                events={home.todayEvents}
              />
              <HomeImportCallout
                visible={home.needsCalendar}
                onImport={home.importCalendar}
              />
              <HomeScreenStatus
                isError={home.isError}
                isSyncing={home.isSyncing}
                onRetry={home.sync}
              />
              {home.hideFailed ? (
                <ErrorNotice
                  compact
                  testID="home-hide-error"
                  message={t("home.event.hideError")}
                />
              ) : null}
            </View>
            <UpcomingSection
              laneStyle={laneStyle}
              contentInset={
                metrics.isMeasured ? metrics.outerInset : metrics.gutter
              }
              now={home.now}
              locale={home.locale}
              displayZone={home.displayZone}
              events={home.upcoming}
              checklistProgress={home.checklistProgress}
              todayEventCount={home.todayEvents.length}
              nextDay={home.nextDay}
              onOpenCalendar={home.openCalendar}
              commands={home.eventCommands}
            />
            <View style={laneStyle}>
              <TodaySection
                now={home.now}
                locale={home.locale}
                displayZone={home.displayZone}
                allDayEvents={home.allDay}
                timedEvents={home.timed}
                checklistProgress={home.checklistProgress}
                hourRange={home.hourRange}
                commands={home.eventCommands}
              />
            </View>
          </ScrollView>
        )}
      </RootPage>
      <FloatingAction
        icon={{ ios: "plus", android: "add" }}
        label={t("home.addPersonalEvent")}
        testID="home-add-personal-event"
        onPress={home.addEvent}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  intro: { gap: Spacing.three },
  content: {
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
  },
  androidContent: { paddingBottom: Layout.fabClearance },
})
