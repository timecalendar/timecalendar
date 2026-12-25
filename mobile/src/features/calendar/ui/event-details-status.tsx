import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import { RootPage, StatusView } from "@/design"
import { PageRhythm } from "@/theme"

import { EventDetailsHeader } from "./event-details-actions"

/** One plain page on Android and the grouped one of iOS, in every state of the screen. */
export const eventDetailsSurface = () =>
  Platform.OS === "android" ? "plain" : "grouped"

export function EventDetailsLoading() {
  const { t } = useTranslation()

  return (
    <EventDetailsStatus>
      <StatusView
        kind="loading"
        presentation="screen"
        title={t("eventDetails.loading")}
      />
    </EventDetailsStatus>
  )
}

export function EventDetailsNotFound() {
  const { t } = useTranslation()

  return (
    <EventDetailsStatus>
      <StatusView
        kind="empty"
        presentation="screen"
        symbol={{
          ios: "calendar.badge.exclamationmark",
          android: "event_busy",
        }}
        title={t("eventDetails.notFound")}
      />
    </EventDetailsStatus>
  )
}

function EventDetailsStatus({ children }: { children: React.ReactNode }) {
  return (
    <>
      <EventDetailsHeader />
      <RootPage
        testID="event-details-status-responsive-owner"
        lane="readable"
        surface={eventDetailsSurface()}
      >
        {(layout) => (
          <View
            testID="event-details-status-responsive-lane"
            style={[layout.laneStyle, styles.lane]}
          >
            {children}
          </View>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  lane: {
    flex: 1,
    paddingTop: PageRhythm.contentTop,
  },
})
