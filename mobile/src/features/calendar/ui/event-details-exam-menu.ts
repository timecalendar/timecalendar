import {
  type ExamResolution,
  type ExamSignals,
  resolveExamStatus,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { useTranslation } from "react-i18next"

import type { HeaderMenuSection } from "@/components/chrome"
import { haptics } from "@/design"
import {
  type EventDetails,
  type MarkUndo,
  toClassShown,
  toExamTarget,
  useExamOverrideActions,
  useExamOverrides,
} from "@/features/calendar/data"
import { canHoldDate } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"

import type { SessionScopeRequest } from "./event-details-scope"

const MARK_ICON = { ios: "graduationcap", android: "check_circle" } as const
const DISMISS_ICON = { ios: "xmark.circle", android: "close" } as const

// The exam override lives in the header's `•••` menu as ONE verb: "Mark as
// exam" or "Not an exam", whatever decided the current status (a keyword, the
// server, a session or a course override). The scope is asked afterwards, and
// only when the course recurs. Each scope writes the smallest override that
// reaches the target, so undoing a choice restores detection instead of
// stacking contradicting overrides.
export function useExamMenu({
  event,
  shownTitle,
  sessions,
  chooseScope,
  isAway,
}: {
  event: EventDetails
  /** The title as shown (a customized subject's name), matched for keywords. */
  shownTitle: string | undefined
  /** Synced sessions sharing the feed title, this one included. */
  sessions: number
  chooseScope: (request: SessionScopeRequest) => void
  /** The date is missing: a press does nothing. */
  isAway: boolean
}): {
  resolution: ExamResolution
  section: HeaderMenuSection
  failed: boolean
  /** It failed because the date is not the one of the screen any more. */
  hasChanged: boolean
} {
  const { t } = useTranslation()
  const overrides = useExamOverrides()
  const actions = useExamOverrideActions()
  const signals: ExamSignals = {
    uid: event.id,
    source: event.kind,
    type: event.type,
    title: shownTitle,
    originalTitle: event.title,
    tags: event.tags.map((tag) => tag.name),
  }
  const resolution = resolveExamStatus(signals, overrides)
  // The status this session inherits from its course (subject override, then
  // detection), without its own override.
  const inherited = resolveExamStatus({ ...signals, uid: undefined }, overrides)
  // Course-wide rules key on the feed title, so only a titled synced event
  // has a course to scope to.
  const subject =
    event.kind === "synced" && (event.title?.trim() ?? "").length > 0
      ? event.title
      : undefined
  const target = !resolution.isExam
  const zone = useDisplayZone()
  const session = toExamTarget(event, zone)
  const shown = toClassShown(event)

  const feedback = (saved: MarkUndo | undefined) => {
    if (saved) haptics.selection()
    else haptics.error()
  }

  const thisSession = () => {
    if (inherited.isExam === target) {
      feedback(actions.clearByUid(session))
    } else {
      feedback(
        target ? actions.markByUid(session) : actions.dismissByUid(session),
      )
    }
  }

  const allSessions = () => {
    if (subject === undefined) return
    const key = normalizeSubjectKey(subject)
    // A course override that already says `target` is rewritten (it also
    // clears this session's own override); otherwise detection is restored
    // when it agrees, and the course is overridden when it does not.
    const keepsOverride = inherited.isOverridden && inherited.isExam === target
    if (!keepsOverride && inherited.autoDetected === target) {
      feedback(actions.clearBySubject(key, shown))
    } else {
      feedback(
        target
          ? actions.markBySubject(key, shown)
          : actions.dismissBySubject(key, shown),
      )
    }
  }

  const label = t(
    target ? "eventDetails.exam.mark" : "eventDetails.exam.notExam",
  )

  return {
    resolution,
    failed: actions.failed,
    hasChanged: actions.hasChanged,
    section: {
      id: "exam",
      actions: canHoldDate(event)
        ? [
            {
              id: target ? "exam-mark" : "exam-dismiss",
              label,
              icon: target ? MARK_ICON : DISMISS_ICON,
              onPress: () => {
                if (isAway) return
                chooseScope({
                  title: label,
                  sessions: subject === undefined ? 1 : sessions,
                  onThisSession: thisSession,
                  onAllSessions: allSessions,
                })
              },
            },
          ]
        : [],
    },
  }
}
