import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, StyleSheet } from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

import {
  ErrorNotice,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
  useIsPane,
  usePaneContext,
} from "@/design"
import {
  type EventDetails,
  eventDayFromParam,
  eventKey,
  eventUidFromParam,
  resolveLocale,
} from "@/features/calendar/data"
import type { LastShown } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import {
  type EffectiveSubject,
  subjectDisplayTitle,
  subjectEditorRoute,
  useEventSubject,
} from "@/features/subject-customization"
import { Spacing } from "@/theme"

import {
  type EventDetailsFailure,
  EventDetailsHeader,
  useEventDetailsToolbar,
} from "./event-details-actions"
import { EventDetailsContent } from "./event-details-content"
import { EventDetailsContentAndroid } from "./event-details-content-android"
import { useExamMenu } from "./event-details-exam-menu"
import { useSessionScopePicker } from "./event-details-scope"
import {
  EventDetailsLoading,
  EventDetailsNotFound,
} from "./event-details-status"
import { eventDetailsSurface } from "./event-details-surface"
import { useShownEvent } from "./use-shown-event"

// The route stays a thin re-export. This screen owns only route/data inputs and
// the three read outcomes; resolved-event actions and presentation remain
// feature-internal UI concerns.
export function EventDetailsScreen() {
  const { uid, day } = useLocalSearchParams<{
    uid?: string | string[]
    day?: string | string[]
  }>()
  return (
    <EventDetailsView
      uid={eventUidFromParam(uid)}
      day={eventDayFromParam(day)}
    />
  )
}

export function EventDetailsView({
  uid,
  day,
  onClose,
}: {
  uid: string | undefined
  /** The date to show, for an event that repeats. */
  day?: string | undefined
  onClose?: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const isPane = useIsPane()
  const {
    event,
    loading,
    subjectOccurrenceCount = 1,
    shown,
    isAway,
    isGone,
    isDeleted,
    hasChanged,
  } = useShownEvent(uid, day)
  const asked = eventKey({ uid: uid ?? "", day })
  const texts = useUnsavedTexts(asked)
  useCloseWhenGone(isGone, onClose, () => {
    // One message: a text that is lost says more than its date.
    if (texts.takeUnsaved()) Alert.alert(t("personalEvents.scope.eventChanged"))
    else if (hasChanged) Alert.alert(t("personalEvents.changedElsewhere"))
  })
  useFocusEffect(() => {
    if (isDeleted && texts.takeUnsaved())
      Alert.alert(t("personalEvents.scope.eventChanged"))
  })
  // A synced course the student customized reads under its own name, emoji
  // and color. The overrides are read HERE, beside the event read, and the
  // loading state holds until both resolved: resolving them only once the
  // details mounted painted the feed title and color for a frame first.
  const { subject, ready } = useEventSubject(
    event?.kind === "synced" ? event : undefined,
  )

  if (uid === undefined && isPane) {
    return (
      <>
        <EventDetailsHeader onClose={onClose} />
        <RootPage
          surface={eventDetailsSurface()}
          lane="readable"
          testID="event-details-empty-pane"
        >
          <StatusView
            kind="empty"
            presentation="screen"
            symbol={{ ios: "calendar", android: "event" }}
            title={t("eventDetails.title")}
            caption={t("workspace.companion.emptyDetails")}
          />
        </RootPage>
      </>
    )
  }

  if (loading || !ready) return <EventDetailsLoading />
  if (event === null) return <EventDetailsNotFound />

  return (
    <ResolvedEventDetails
      // What is open in it (a question, a text) is about this event.
      key={asked}
      event={event}
      subject={subject}
      subjectOccurrenceCount={subjectOccurrenceCount}
      isAway={isAway}
      place={shown}
      onTaskText={texts.note}
      onClose={onClose}
    />
  )
}

/**
 * The tasks whose text is saved nowhere. The details keep them: the line of a task can go
 * away with its event in the moment that follows the letter.
 */
function useUnsavedTexts(asked: string) {
  const unsaved = useRef({ asked, tasks: new Set<string>() })
  return {
    note: (uuid: string, isSaved: boolean) => {
      if (unsaved.current.asked !== asked)
        unsaved.current = { asked, tasks: new Set() }
      if (isSaved) unsaved.current.tasks.delete(uuid)
      else unsaved.current.tasks.add(uuid)
    },
    /** Whether there was one. It is told once. */
    takeUnsaved: (): boolean => {
      const { asked: ofDate, tasks } = unsaved.current
      const isLost = ofDate === asked && tasks.size > 0
      tasks.clear()
      return isLost
    },
  }
}

/**
 * The date of the details shows no more: they close, as soon as nothing is over them. No
 * other date takes its place. Once for each opening: the page can be slow to go, and is
 * drawn again meanwhile.
 */
function useCloseWhenGone(
  isGone: boolean,
  onClose: (() => void) | undefined,
  tell: () => void,
): void {
  const router = useRouter()
  const pane = usePaneContext()
  const isClosed = useRef(false)
  useFocusEffect(() => {
    if (!isGone) {
      isClosed.current = false
      return
    }
    if (isClosed.current) return
    isClosed.current = true
    if (pane.presentation === "pane") (onClose ?? pane.onClose)?.()
    else if (router.canGoBack()) router.back()
    else router.replace("/")
    tell()
  })
}

const FAILURES = {
  hide: "eventDetails.hide.error",
  delete: "eventDetails.delete.error",
  changed: "personalEvents.scope.eventChanged",
} as const satisfies Record<EventDetailsFailure, string>

function ResolvedEventDetails({
  event,
  subject,
  subjectOccurrenceCount,
  isAway,
  place,
  onTaskText,
  onClose,
}: {
  event: EventDetails
  subject: EffectiveSubject | undefined
  subjectOccurrenceCount: number
  /** The date is missing: its actions do nothing. */
  isAway: boolean
  /** Where the date is now, for a question that is open. */
  place: LastShown | null
  onTaskText: (uuid: string, isSaved: boolean) => void
  onClose?: (() => void) | undefined
}) {
  const { t, i18n } = useTranslation()
  const router = useRouter()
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
  const { chooseScope, scopeDialog } = useSessionScopePicker()
  const exam = useExamMenu({
    event,
    shownTitle: shown.title,
    sessions: subjectOccurrenceCount,
    chooseScope,
    isAway,
  })
  const { toolbar, failure, question } = useEventDetailsToolbar(event, {
    shown,
    onCustomizeSubject:
      subject === undefined
        ? undefined
        : () => router.push(subjectEditorRoute(subject.key)),
    examSection: exam.section,
    sessions: subjectOccurrenceCount,
    chooseScope,
    isAway,
    place,
    onClose,
  })

  const errorMessage =
    failure !== undefined
      ? t(FAILURES[failure])
      : exam.failed
        ? t(exam.hasChanged ? FAILURES.changed : "eventDetails.exam.error")
        : undefined
  // While a checklist row is lifted the page holds still, so the row never
  // slides out from under the finger dragging it.
  const [reordering, setReordering] = useState(false)
  const isAndroid = Platform.OS === "android"
  const Content = isAndroid ? EventDetailsContentAndroid : EventDetailsContent

  return (
    <>
      <EventDetailsHeader toolbar={toolbar} onClose={onClose} />
      <RootPage
        scrollsUnderHeader
        surface={eventDetailsSurface()}
        testID="event-details-responsive-owner"
        lane="readable"
      >
        {(layout) => (
          // The checklist is an inline form (G3-M8): react-native-keyboard-controller
          // (KeyboardProvider in the root layout, runtime.md → Native deps)
          // scrolls the focused note above the keyboard, and "handled" lets a tap
          // on a check, a note or "Add task" land while the keyboard is open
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
            contentContainerStyle={[
              layout.laneStyle,
              pageContentInsets(),
              isAndroid && styles.edgeToEdge,
            ]}
          >
            {errorMessage !== undefined && (
              <ErrorNotice
                message={errorMessage}
                style={[pageBlockStyle, isAndroid && styles.notice]}
                testID="event-details-error"
              />
            )}
            <Content
              event={shown}
              subject={subject}
              isExam={exam.resolution.isExam}
              locale={locale}
              displayZone={displayZone}
              isAway={isAway}
              onChecklistReorderActiveChange={setReordering}
              onTaskText={onTaskText}
            />
          </KeyboardAwareScrollView>
        )}
      </RootPage>
      {scopeDialog}
      {question}
    </>
  )
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  // Plain rows carry their own margins and run from edge to edge, right under the bar.
  edgeToEdge: { paddingHorizontal: 0, paddingTop: 0 },
  notice: { marginHorizontal: Spacing.three },
})
