import { useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { ErrorNotice, RootPage } from "@/design"
import {
  type EventDetails,
  eventUidFromParam,
  resolveLocale,
  useEventDetails,
} from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { Spacing } from "@/theme"

import {
  EventDetailsHeader,
  useEventDetailsAction,
} from "./event-details-actions"
import { EventDetailsContent } from "./event-details-content"
import {
  EventDetailsLoading,
  EventDetailsNotFound,
} from "./event-details-status"

// The route stays a thin re-export. This screen owns only route/data inputs and
// the three read outcomes; resolved-event actions and presentation remain
// feature-internal UI concerns.
export function EventDetailsScreen() {
  const { uid: param } = useLocalSearchParams<{ uid?: string | string[] }>()
  const { event, loading } = useEventDetails(eventUidFromParam(param))

  if (loading) return <EventDetailsLoading />
  if (event === null) return <EventDetailsNotFound />

  return <ResolvedEventDetails event={event} />
}

function ResolvedEventDetails({ event }: { event: EventDetails }) {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const { action, failed } = useEventDetailsAction(event)

  return (
    <>
      <EventDetailsHeader action={action} />
      <RootPage
        scrollsUnderHeader
        testID="event-details-responsive-owner"
        lane="readable"
      >
        {(layout) => (
          // The checklist is an inline form (G3-M8): react-native-keyboard-controller
          // (KeyboardProvider in the root layout, runtime.md → Native deps)
          // scrolls the focused note above the keyboard, and "handled" lets a tap
          // on a checkbox / ↑ / ↓ / × land while the keyboard is open instead of
          // only dismissing it.
          <KeyboardAwareScrollView
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            bottomOffset={Spacing.four}
            testID="event-details-content"
            style={styles.scroll}
            contentContainerStyle={[layout.laneStyle, styles.content]}
          >
            {failed && <ErrorNotice message={t("eventDetails.hide.error")} />}
            <EventDetailsContent
              event={event}
              locale={locale}
              displayZone={displayZone}
            />
          </KeyboardAwareScrollView>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.four,
  },
})
