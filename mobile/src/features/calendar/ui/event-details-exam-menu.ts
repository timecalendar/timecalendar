import type { TFunction } from "i18next"
import { Alert, Platform } from "react-native"

import type { HeaderMenuAction, HeaderMenuSection } from "@/components/chrome"
import { haptics } from "@/design"
import {
  displayEventTitle,
  type ExamResolution,
} from "@/features/calendar/data"

export interface EventExamControl {
  resolution: ExamResolution
  /** Raw feed title when synced (for subject-scoped exam rules). */
  rawTitle?: string | undefined
  /** The title as shown, used to name the course in the dismiss prompt. */
  displayTitle?: string | undefined
  /** Total synced occurrences sharing the raw feed title. */
  occurrenceCount: number
  onMarkOccurrence: () => void
  onMarkSubject: () => void
  onDismissOccurrence: () => void
  onDismissSubject: () => void
  onResetOccurrence: () => void
  onResetSubject: () => void
}

const MARK_ICON = { ios: "graduationcap", android: "check_circle" } as const
const DISMISS_ICON = { ios: "xmark.circle", android: "close" } as const
const RESET_ICON = {
  ios: "arrow.counterclockwise",
  android: "history",
} as const

// The exam overrides live in the header's `•••` menu, not inline on the page
// (the details stay a read of the course; the hero's "Exam" badge is the only
// inline trace). The items mirror the web sheet's menu: what is offered depends
// on whether the event counts as an exam now and on who decided that.
export function examMenuSection(
  control: EventExamControl,
  t: TFunction,
): HeaderMenuSection {
  const { resolution, rawTitle, occurrenceCount } = control
  const canScopeToSubject = rawTitle !== undefined && rawTitle.trim().length > 0
  const actions: HeaderMenuAction[] = []
  const add = (
    id: string,
    label: string,
    icon: HeaderMenuAction["icon"],
    onPress: () => void,
  ) => actions.push({ id, label, icon, onPress })

  if (!resolution.isExam) {
    if (!resolution.isOverridden) {
      add(
        "exam-mark",
        t("eventDetails.exam.mark"),
        MARK_ICON,
        control.onMarkOccurrence,
      )
      if (canScopeToSubject && occurrenceCount > 1) {
        add(
          "exam-mark-subject",
          t("eventDetails.exam.markSubject"),
          MARK_ICON,
          control.onMarkSubject,
        )
      }
    } else if (resolution.source === "dismissed-subject") {
      add(
        "exam-mark",
        t("eventDetails.exam.restoreThisSession"),
        MARK_ICON,
        control.onMarkOccurrence,
      )
      if (canScopeToSubject) {
        add(
          "exam-reset-subject",
          t("eventDetails.exam.resetSubject"),
          RESET_ICON,
          control.onResetSubject,
        )
      }
    } else {
      add(
        "exam-restore",
        t("eventDetails.exam.restore"),
        RESET_ICON,
        control.onResetOccurrence,
      )
    }
  } else if (resolution.source === "manual-occurrence") {
    add(
      "exam-dismiss",
      t("eventDetails.exam.notExam"),
      DISMISS_ICON,
      resolution.autoDetected
        ? control.onDismissOccurrence
        : control.onResetOccurrence,
    )
    if (canScopeToSubject) {
      add(
        "exam-mark-subject",
        t("eventDetails.exam.markSubject"),
        MARK_ICON,
        control.onMarkSubject,
      )
    }
  } else if (resolution.source === "manual-subject") {
    add(
      "exam-dismiss",
      t("eventDetails.exam.notThisSession"),
      DISMISS_ICON,
      control.onDismissOccurrence,
    )
    if (canScopeToSubject) {
      add(
        "exam-reset-subject",
        t("eventDetails.exam.resetSubject"),
        RESET_ICON,
        control.onResetSubject,
      )
    }
  } else {
    add("exam-dismiss", t("eventDetails.exam.notExam"), DISMISS_ICON, () =>
      dismissAutoDetected(control, canScopeToSubject, t),
    )
  }

  return { id: "exam", actions }
}

// An auto-detected exam that recurs asks once whether the dismissal covers
// this session or every session of the course.
function dismissAutoDetected(
  control: EventExamControl,
  canScopeToSubject: boolean,
  t: TFunction,
) {
  const { rawTitle, displayTitle, occurrenceCount } = control
  if (!canScopeToSubject || occurrenceCount <= 1) {
    control.onDismissOccurrence()
    return
  }
  haptics.selection()
  Alert.alert(
    t("eventDetails.exam.dismissScope.title"),
    t("eventDetails.exam.dismissScope.message", {
      title: displayEventTitle(
        displayTitle ?? rawTitle,
        t("calendar.event.noTitle"),
      ),
      count: occurrenceCount,
    }),
    [
      {
        text: t("eventDetails.exam.dismissScope.onlyThis"),
        onPress: control.onDismissOccurrence,
      },
      {
        text: t("eventDetails.exam.dismissScope.allSessions", {
          count: occurrenceCount,
        }),
        onPress: control.onDismissSubject,
      },
      { text: t("common.cancel"), style: "cancel" },
    ],
    Platform.OS === "android" ? { cancelable: true } : undefined,
  )
}
