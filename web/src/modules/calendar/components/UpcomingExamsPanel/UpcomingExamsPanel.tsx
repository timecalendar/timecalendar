import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import {
  useWorkspaceActions,
  useWorkspaceStore,
} from "../../store/calendarStore"
import type { WorkspaceEvent } from "../../types"
import { ExamDismissScopeUI } from "./ExamDismissScopeUI"
import { IgnoredExamsDrawer } from "./IgnoredExamsDrawer"
import { UpcomingExamRowUI } from "./UpcomingExamRowUI"
import { UpcomingExamsHeaderUI } from "./UpcomingExamsHeaderUI"
import { collectUpcomingExams, subjectKeyOf } from "./upcomingExams"

export type UpcomingExamsPanelProps = {
  events: readonly WorkspaceEvent[]
  now: Date
  onOpenEvent: (event: WorkspaceEvent) => void
}

type DismissScope = "occurrence" | "subject"

/**
 * Compact upcoming-exams countdown + quiet "Examens ignorés" recovery drawer
 * in the sidebar, with 1-click false-positive dismissal and Undo.
 */
export function UpcomingExamsPanel({
  events,
  now,
  onOpenEvent,
}: UpcomingExamsPanelProps) {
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

  const dismissWithUndo = (event: WorkspaceEvent, scope: DismissScope) => {
    const snapshot = examOverrides
    const rawTitle = event.originalTitle ?? event.title
    const resolution = event.examResolution
    const manual = resolution !== undefined && !resolution.autoDetected
    if (scope === "subject") {
      if (manual && resolution.source === "manual-subject")
        actions.clearExamBySubject(rawTitle, event.uid)
      else actions.dismissExamBySubject(rawTitle, event.uid)
    } else if (manual && resolution.source === "manual-occurrence") {
      actions.clearExamByUid(event.uid)
    } else {
      actions.dismissExamByUid(event.uid)
    }
    setScopeTargetKey(null)
    toast("Retiré des examens", {
      action: {
        label: "Annuler",
        onClick: () => actions.restoreExamOverrides(snapshot),
      },
    })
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
    toast.success("Examen rétabli pour cette séance")
  }

  return (
    <Box component="section" aria-label="Examens à venir">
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
      {scopeTarget && countOf(scopeTarget) > 1 && (
        <ExamDismissScopeUI
          title={scopeTarget.title}
          count={countOf(scopeTarget)}
          onOccurrence={() => dismissWithUndo(scopeTarget, "occurrence")}
          onSubject={() => dismissWithUndo(scopeTarget, "subject")}
          onCancel={() => setScopeTargetKey(null)}
        />
      )}
      {dismissed.length > 0 && (
        <IgnoredExamsDrawer events={dismissed} onRestore={handleRestore} />
      )}
    </Box>
  )
}
