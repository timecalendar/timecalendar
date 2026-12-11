import { useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import { ErrorNotice, RootPage } from "@/design"
import {
  type EventDetails,
  eventUidFromParam,
  resolveLocale,
  useEventDetails,
} from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import {
  subjectDisplayTitle,
  useEventSubject,
} from "@/features/subject-customization"
import { Spacing } from "@/theme"

import {
  EventDetailsHeader,
  useEventDetailsToolbar,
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
  // A synced course the student customized reads under its own name, emoji
  // and color (subject customization). The toolbar keeps the feed event for
  // hide-by-name, which matches the feed title; Share sends what is shown.
  const subject = useEventSubject(
    event.kind === "synced" ? event.id : undefined,
  )
  const shown: EventDetails =
    subject?.isCustomized === true
      ? {
          ...event,
          title: subjectDisplayTitle(subject),
          color: subject.color,
        }
      : event
  const { toolbar, failure } = useEventDetailsToolbar(event, shown)

  return (
    <>
      <EventDetailsHeader toolbar={toolbar} />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        testID="event-details-responsive-owner"
        lane="readable"
      >
        {(layout) => (
          // The checklist is an inline form (G3-M8): react-native-keyboard-controller
          // (KeyboardProvider in the root layout, runtime.md → Native deps)
          // scrolls the focused note above the keyboard, and "handled" lets a tap
          // on a check, a row menu or "Add item" land while the keyboard is open
          // instead of only dismissing it. A drag dismisses the keyboard, tracking
          // the finger on iOS as Reminders does.
          <KeyboardAwareScrollView
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={
              Platform.OS === "ios" ? "interactive" : "on-drag"
            }
            bottomOffset={Spacing.four}
            testID="event-details-content"
            style={styles.scroll}
            contentContainerStyle={[layout.laneStyle, styles.content]}
          >
            {failure !== undefined && (
              <ErrorNotice
                message={t(
                  failure === "hide"
                    ? "eventDetails.hide.error"
                    : "eventDetails.delete.error",
                )}
                style={styles.error}
                testID="event-details-error"
              />
            )}
            <EventDetailsContent
              event={shown}
              subject={subject}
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
    paddingBottom: Spacing.five,
  },
  error: { marginBottom: Spacing.four },
})
