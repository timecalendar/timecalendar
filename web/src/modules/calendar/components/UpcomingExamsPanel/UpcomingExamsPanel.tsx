import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import {
  useWorkspaceActions,
  useWorkspaceStore,
} from "../../store/calendarStore"
import type { ExamScope } from "../../store/subjectReducers"
import type { WorkspaceEvent } from "../../types"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"
import { IgnoredExamsDrawer } from "./IgnoredExamsDrawer"
import { UpcomingExamRowUI } from "./UpcomingExamRowUI"
import { UpcomingExamsHeaderUI } from "./UpcomingExamsHeaderUI"
import { subjectKeyOf } from "../../business/subjectIdentity"
import { collectUpcomingExams } from "./upcomingExams"
import { useTranslation } from "react-i18next"

export type UpcomingExamsPanelProps = {
  events: readonly WorkspaceEvent[]
  now: Date
  onOpenEvent: (event: WorkspaceEvent) => void
}

/**
 * Compact upcoming-exams countdown + quiet "Examens ignorés" recovery drawer
 * in the sidebar, with 1-click false-positive dismissal and Undo.
 */
export function UpcomingExamsPanel({
  events,
  now,
  onOpenEvent,
}: UpcomingExamsPanelProps) {
  const { t } = useTranslation("calendar")
  const examOverrides = useWorkspaceStore((state) => state.examOverrides)
  const actions = useWorkspaceActions()
  const [scopeTargetKey, setScopeTargetKey] = useState<string | null>(null)
  const { upcoming, dismissed, subjectCounts } = useMemo(
    () => collectUpcomingExams(events, now),
    [events, now],
  )

  if (upcoming.length === 0 && dismissed.length === 0) return null

  const countOf = (event: WorkspaceEvent) =>
    subjectCounts.get(subjectKeyOf(event)) ?? 0
  const scopeTarget = scopeTargetKey
    ? (upcoming.find((event) => event.key === scopeTargetKey) ?? null)
    : null

  const dismissWithUndo = (event: WorkspaceEvent, scope: ExamScope) => {
    const snapshot = examOverrides
    actions.setEventExamStatus(event, false, scope)
    setScopeTargetKey(null)
    toast(
      scope === "subject" ? t("examMenu.toast.allRemoved") : t("exams.removed"),
      {
        action: {
          label: t("exams.undo"),
          onClick: () => actions.restoreExamOverrides(snapshot),
        },
      },
    )
  }

  const handleDismissClick = (event: WorkspaceEvent) => {
    if (
      event.examResolution?.source !== "manual-occurrence" &&
      countOf(event) > 1
    )
      setScopeTargetKey(event.key)
    else dismissWithUndo(event, "occurrence")
  }

  const handleRestore = (event: WorkspaceEvent) => {
    // Restoring a single row of a subject-wide dismissal adds an occurrence
    // override without silently clearing the rule for other sessions.
    if (event.examResolution?.source === "dismissed-subject")
      actions.markExamByUid(event.uid)
    else actions.clearExamByUid(event.uid)
    toast.success(t("exams.restoredOccurrence"))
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
              onDismiss={() => handleDismissClick(event)}
            />
          ))}
        </Stack>
      )}
      <SessionScopeDialogUI
        open={scopeTarget !== null && countOf(scopeTarget) > 1}
        title={t("examMenu.notAnExam")}
        onCancel={() => setScopeTargetKey(null)}
        onConfirm={(scope) => {
          if (scopeTarget) dismissWithUndo(scopeTarget, scope)
        }}
      />
      {dismissed.length > 0 && (
        <IgnoredExamsDrawer events={dismissed} onRestore={handleRestore} />
      )}
    </Box>
  )
}
