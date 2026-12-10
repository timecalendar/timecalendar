import { useTranslation } from "react-i18next"
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { FloatingAction } from "@/components/chrome"
import { ThemedView, useAdaptiveLayout } from "@/design"
import { Layout, Spacing, useTheme } from "@/theme"

import { HomeImportCallout } from "./home-screen/home-import-callout"
import { HomeScreenHeader } from "./home-screen/home-screen-header"
import { HomeScreenStatus } from "./home-screen/home-screen-status"
import { TodaySection } from "./home-screen/today-section"
import { UpcomingSection } from "./home-screen/upcoming-section"
import { useHomeScreenController } from "./home-screen/use-home-screen-controller"
import { WelcomeCard } from "./home-screen/welcome-card"

export function HomeScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const home = useHomeScreenController()
  const { laneStyle, metrics, onLayout } = useAdaptiveLayout("standard")

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View
          testID="home-responsive-owner"
          style={styles.responsiveOwner}
          onLayout={onLayout}
        >
          <View style={laneStyle}>
            <HomeScreenHeader onAdd={home.addEvent} />
          </View>
          <ScrollView
            testID="home-scroll"
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              Platform.OS === "android"
                ? styles.androidContent
                : styles.iosContent,
            ]}
            refreshControl={
              <RefreshControl
                testID="home-refresh"
                refreshing={home.isSyncing}
                onRefresh={home.sync}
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
              onPressEvent={home.openEvent}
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
                onPressEvent={home.openEvent}
              />
            </View>
          </ScrollView>
          <FloatingAction
            icon={{ ios: "plus", android: "add" }}
            label={t("home.addPersonalEvent")}
            testID="home-add-personal-event"
            onPress={home.addEvent}
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  responsiveOwner: { flex: 1 },
  scroll: { flex: 1 },
  intro: { gap: Spacing.three },
  content: {
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
  },
  androidContent: { paddingBottom: Layout.fabClearance },
  iosContent: { paddingBottom: 112 },
})
