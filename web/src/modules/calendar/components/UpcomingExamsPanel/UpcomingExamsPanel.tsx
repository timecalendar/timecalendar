import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { subjectKeyOfEvent } from "../../business/longTitles"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions } from "../../store/calendarStore"
import type { ExamScope } from "../../store/workspaceEdits"
import type { WorkspaceEvent } from "../../types"
import { SessionScopeDialogUI } from "../SessionScopeDialogUI"
import { IgnoredExamsDrawer } from "./IgnoredExamsDrawer"
import { UpcomingExamRowUI } from "./UpcomingExamRowUI"
import { UpcomingExamsHeaderUI } from "./UpcomingExamsHeaderUI"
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
  const savedMessage = useSavedMessage()
  const [scopeTargetKey, setScopeTargetKey] = useState<string | null>(null)
  const { upcoming, dismissed, subjectCounts } = useMemo(
    () => collectUpcomingExams(events, now),
    [events, now],
  )

  if (upcoming.length === 0 && dismissed.length === 0) return null

  const countOf = (event: WorkspaceEvent) =>
    subjectCounts.get(subjectKeyOfEvent(event)) ?? 0
  const scopeTarget = scopeTargetKey
    ? (upcoming.find((event) => event.key === scopeTargetKey) ?? null)
    : null

  const dismissWithUndo = async (event: WorkspaceEvent, scope: ExamScope) => {
    setScopeTargetKey(null)
    const saved = await workspaceActions.setEventExamStatus(event, false, scope)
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
      setScopeTargetKey(event.key)
    else void dismissWithUndo(event, "occurrence")
  }

  const handleRestore = async (event: WorkspaceEvent) => {
    // Restoring a single row of a subject-wide dismissal adds an occurrence
    // override without silently clearing the rule for other sessions.
    const saved =
      event.examResolution?.source === "dismissed-subject"
        ? await workspaceActions.markExamByUid(event.uid)
        : await workspaceActions.clearExamByUid(event.uid)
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
          if (scopeTarget) void dismissWithUndo(scopeTarget, scope)
        }}
      />
      {dismissed.length > 0 && (
        <IgnoredExamsDrawer
          events={dismissed}
          onRestore={(event) => void handleRestore(event)}
        />
      )}
    </Box>
  )
}
