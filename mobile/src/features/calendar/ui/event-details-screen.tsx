import { useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import {
  ErrorNotice,
  haptics,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
} from "@/design"
import {
  type EventDetails,
  eventUidFromParam,
  resolveExamStatus,
  resolveLocale,
  useEventDetails,
  useExamOverrideActions,
  useExamOverrides,
} from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import {
  type EffectiveSubject,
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
  type EventExamControl,
  examMenuSection,
} from "./event-details-exam-menu"
import {
  EventDetailsLoading,
  EventDetailsNotFound,
} from "./event-details-status"

// The route stays a thin re-export. This screen owns only route/data inputs and
// the three read outcomes; resolved-event actions and presentation remain
// feature-internal UI concerns.
export function EventDetailsScreen() {
  const { uid: param } = useLocalSearchParams<{ uid?: string | string[] }>()
  const {
    event,
    loading,
    subjectOccurrenceCount = 1,
  } = useEventDetails(eventUidFromParam(param))
  // A synced course the student customized reads under its own name, emoji
  // and color. The overrides are read HERE, beside the event read, and the
  // loading state holds until both resolved: resolving them only once the
  // details mounted painted the feed title and color for a frame first.
  const { subject, ready } = useEventSubject(
    event?.kind === "synced" ? event : undefined,
  )

  if (loading || !ready) return <EventDetailsLoading />
  if (event === null) return <EventDetailsNotFound />

  return (
    <ResolvedEventDetails
      event={event}
      subject={subject}
      subjectOccurrenceCount={subjectOccurrenceCount}
    />
  )
}

function ResolvedEventDetails({
  event,
  subject,
  subjectOccurrenceCount,
}: {
  event: EventDetails
  subject: EffectiveSubject | undefined
  subjectOccurrenceCount: number
}) {
  const { t, i18n } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  // The toolbar keeps the feed event for hide-by-name, which matches the feed
  // title; Share sends what is shown.
  const shown: EventDetails =
    subject?.isCustomized === true
      ? {
          ...event,
          title: subjectDisplayTitle(subject),
          color: subject.color,
        }
      : event
  const examOverrides = useExamOverrides()
  const examActions = useExamOverrideActions()
  const rawTitle = event.kind === "synced" ? event.title : undefined
  const occurrenceCount = subjectOccurrenceCount
  const examResolution = resolveExamStatus(
    {
      uid: event.id,
      source: event.kind,
      type: event.type,
      title: shown.title,
      originalTitle: event.title,
      tags: event.tags.map((tag) => tag.name),
    },
    examOverrides,
  )

  const feedback = (ok: boolean) => {
    if (ok) haptics.selection()
    else haptics.error()
  }

  const examControl: EventExamControl = {
    resolution: examResolution,
    rawTitle,
    displayTitle: shown.title,
    occurrenceCount,
    onMarkOccurrence: () => feedback(examActions.markByUid(event.id)),
    onMarkSubject: () => {
      if (rawTitle !== undefined) {
        feedback(examActions.markBySubject(rawTitle, event.id))
      }
    },
    onDismissOccurrence: () => feedback(examActions.dismissByUid(event.id)),
    onDismissSubject: () => {
      if (rawTitle !== undefined) {
        feedback(examActions.dismissBySubject(rawTitle, event.id))
      }
    },
    onResetOccurrence: () => feedback(examActions.clearByUid(event.id)),
    onResetSubject: () => {
      if (rawTitle !== undefined) {
        feedback(examActions.clearBySubject(rawTitle, event.id))
      }
    },
  }

  const { toolbar, failure } = useEventDetailsToolbar(
    event,
    shown,
    examMenuSection(examControl, t),
  )

  const errorMessage =
    failure !== undefined
      ? t(
          failure === "hide"
            ? "eventDetails.hide.error"
            : "eventDetails.delete.error",
        )
      : examActions.failed
        ? t("eventDetails.exam.error")
        : undefined
  // While a checklist row is lifted the page holds still, so the row never
  // slides out from under the finger dragging it.
  const [reordering, setReordering] = useState(false)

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
          // on a check, a note or "Add item" land while the keyboard is open
          // instead of only dismissing it. A drag dismisses the keyboard, tracking
          // the finger on iOS as Reminders does.
          <KeyboardAwareScrollView
            scrollEnabled={!reordering}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={
              Platform.OS === "ios" ? "interactive" : "on-drag"
            }
            bottomOffset={Spacing.four}
            testID="event-details-content"
            style={styles.scroll}
            contentContainerStyle={[layout.laneStyle, pageContentInsets()]}
          >
            {errorMessage !== undefined && (
              <ErrorNotice
                message={errorMessage}
                style={pageBlockStyle}
                testID="event-details-error"
              />
            )}
            <EventDetailsContent
              event={shown}
              subject={subject}
              isExam={examResolution.isExam}
              locale={locale}
              displayZone={displayZone}
              onChecklistReorderActiveChange={setReordering}
            />
          </KeyboardAwareScrollView>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
})
