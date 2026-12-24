import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useMemo, useState } from "react"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import { useToast } from "@/lib/useToast"
import { subjectKeyOfEvent } from "../../business/longTitles"
import { useSavedMessage } from "../../business/useSavedMessage"
import {
  tieActions,
  type WorkspaceActions,
  workspaceActions,
} from "../../store/calendarStore"
import type { SessionScope } from "../../store/workspaceEdits"
import type { WorkspaceEvent } from "../../types"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"
import { GoneExamsUI } from "./GoneExamsUI"
import { IgnoredExamsDrawer } from "./IgnoredExamsDrawer"
import { UpcomingExamRowUI } from "./UpcomingExamRowUI"
import { UpcomingExamsHeaderUI } from "./UpcomingExamsHeaderUI"
import { collectUpcomingExams } from "./upcomingExams"
import { useTranslation } from "react-i18next"

export type UpcomingExamsPanelProps = {
  events: readonly WorkspaceEvent[]
  /** Marked by the student, and no longer in the timetable. */
  goneExams: readonly ClassCopy[]
  now: Date
  onOpenEvent: (event: WorkspaceEvent) => void
}

/**
 * Compact upcoming-exams countdown + quiet "Examens ignorés" recovery drawer
 * in the sidebar, with 1-click false-positive dismissal and Undo.
 */
export function UpcomingExamsPanel({
  events,
  goneExams,
  now,
  onOpenEvent,
}: UpcomingExamsPanelProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [asking, setAsking] = useState<{
    key: string
    actions: WorkspaceActions
  } | null>(null)
  const { upcoming, dismissed, subjectCounts } = useMemo(
    () => collectUpcomingExams(events, now),
    [events, now],
  )

  if (upcoming.length + dismissed.length + goneExams.length === 0) return null

  const countOf = (event: WorkspaceEvent) =>
    subjectCounts.get(subjectKeyOfEvent(event)) ?? 0
  const scopeTarget = asking
    ? (upcoming.find((event) => event.key === asking.key) ?? null)
    : null

  const dismissWithUndo = async (
    event: WorkspaceEvent | ClassCopy,
    scope: SessionScope,
    actions = workspaceActions,
  ) => {
    setAsking(null)
    const saved = await actions.setEventExamStatus(event, false, scope)
    if (!saved) return
    toast(
      savedMessage(
        scope === "subject"
          ? t("examMenu.toast.allRemoved")
          : t("exams.removed"),
      ),
      { action: { label: t("exams.undo"), onClick: () => void saved.undo() } },
    )
  }

  const handleDismissClick = (event: WorkspaceEvent) => {
    if (
      event.examResolution?.source !== "manual-occurrence" &&
      countOf(event) > 1
    )
      setAsking({ key: event.key, actions: tieActions() })
    else void dismissWithUndo(event, "occurrence")
  }

  const handleRestore = async (event: WorkspaceEvent) => {
    // Restoring a single row of a subject-wide dismissal adds an occurrence
    // override without silently clearing the rule for other sessions.
    const saved = await workspaceActions.setEventExamStatus(
      event,
      true,
      "occurrence",
    )
    if (saved) toast.success(savedMessage(t("exams.restoredOccurrence")))
  }

  return (
    <Box component="section" aria-label={t("exams.title")}>
      <UpcomingExamsHeaderUI count={upcoming.length} />
      {upcoming.length > 0 && (
        <Stack spacing={1}>
          {upcoming.map((event) => (
            <UpcomingExamRowUI
              key={event.key}
              event={event}
              now={now}
              onOpen={() => onOpenEvent(event)}
              // Its title makes it an exam: the student can change it.
              onDismiss={
                event.personalId ? undefined : () => handleDismissClick(event)
              }
            />
          ))}
        </Stack>
      )}
      <SessionScopeDialogUI
        open={scopeTarget !== null && countOf(scopeTarget) > 1}
        title={t("examMenu.notAnExam")}
        onCancel={() => setAsking(null)}
        onConfirm={(scope) => {
          if (scopeTarget)
            void dismissWithUndo(scopeTarget, scope, asking?.actions)
        }}
      />
      {goneExams.length > 0 && (
        <GoneExamsUI
          exams={goneExams}
          onRemove={(exam) => void dismissWithUndo(exam, "occurrence")}
        />
      )}
      {dismissed.length > 0 && (
        <IgnoredExamsDrawer
          events={dismissed}
          onRestore={(event) => void handleRestore(event)}
        />
      )}
    </Box>
  )
}
