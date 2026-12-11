import CloseRounded from "@mui/icons-material/CloseRounded"
import ExpandLessRounded from "@mui/icons-material/ExpandLessRounded"
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { differenceInCalendarDays, format } from "date-fns"
import { fr } from "date-fns/locale"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { AppButton } from "@/design/components"
import { eventInterval } from "../helpers/dateHelpers"
import type { ExamOverrides } from "../helpers/examDetection"
import { eventColorVars, eventVarsSx } from "../helpers/eventStyle"
import { normalizeSubjectKey } from "../helpers/subjectOverrides"
import type { WorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"

const UPCOMING_EXAM_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const MAX_SIDEBAR_EXAMS = 5

export type UpcomingExamsPanelProps = {
  events: readonly WorkspaceEvent[]
  now: Date
  examOverrides: ExamOverrides
  store: WorkspaceStore
  onOpenEvent: (event: WorkspaceEvent) => void
}

function countdownLabel(start: Date, now: Date): string {
  const days = Math.max(0, differenceInCalendarDays(start, now))
  if (days === 0) return "Auj."
  if (days === 1) return "Dem."
  return `J-${days}`
}

/**
 * Compact upcoming-exams countdown + quiet "Examens ignorés" recovery drawer
 * in the sidebar, with 1-click false-positive dismissal and Undo.
 */
export function UpcomingExamsPanel({
  events,
  now,
  examOverrides,
  store,
  onOpenEvent,
}: UpcomingExamsPanelProps) {
  const [scopeTargetKey, setScopeTargetKey] = useState<string | null>(null)
  const [ignoredOpen, setIgnoredOpen] = useState(false)

  const { upcoming, dismissed, subjectCounts } = useMemo(() => {
    const nowMs = now.getTime()
    const horizonMs = nowMs + UPCOMING_EXAM_WINDOW_MS
    const active: WorkspaceEvent[] = []
    const hidden: WorkspaceEvent[] = []
    const counts = new Map<string, number>()

    for (const event of events) {
      if (event.canceled) continue
      const { start, end } = eventInterval(event)
      if (end.getTime() <= nowMs || start.getTime() > horizonMs) continue
      const resolution = event.examResolution
      const isExam = resolution ? resolution.isExam : event.type === "exam"
      if (isExam) {
        active.push(event)
        const key = normalizeSubjectKey(event.originalTitle ?? event.title)
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
      } else if (resolution?.autoDetected) {
        hidden.push(event)
      }
    }

    active.sort((a, b) => a.start.localeCompare(b.start))
    hidden.sort((a, b) => a.start.localeCompare(b.start))
    return {
      upcoming: active.slice(0, MAX_SIDEBAR_EXAMS),
      dismissed: hidden.slice(0, MAX_SIDEBAR_EXAMS),
      subjectCounts: counts,
    }
  }, [events, now])

  if (upcoming.length === 0 && dismissed.length === 0) return null

  const scopeTargetEvent = scopeTargetKey
    ? (upcoming.find((event) => event.key === scopeTargetKey) ?? null)
    : null
  const scopeTargetCount = scopeTargetEvent
    ? (subjectCounts.get(
        normalizeSubjectKey(
          scopeTargetEvent.originalTitle ?? scopeTargetEvent.title,
        ),
      ) ?? 0)
    : 0

  const dismissWithUndo = (
    event: WorkspaceEvent,
    scope: "occurrence" | "subject",
  ) => {
    const snapshot = examOverrides
    const rawTitle = event.originalTitle ?? event.title
    const resolution = event.examResolution
    if (scope === "subject") {
      if (resolution?.source === "manual-subject" && !resolution.autoDetected) {
        store.clearExamBySubject(rawTitle, event.uid)
      } else {
        store.dismissExamBySubject(rawTitle, event.uid)
      }
    } else if (
      resolution?.source === "manual-occurrence" &&
      !resolution.autoDetected
    ) {
      store.clearExamByUid(event.uid)
    } else {
      store.dismissExamByUid(event.uid)
    }
    setScopeTargetKey(null)
    toast("Retiré des examens", {
      action: {
        label: "Annuler",
        onClick: () => store.restoreExamOverrides(snapshot),
      },
    })
  }

  const handleDismissClick = (event: WorkspaceEvent) => {
    const source = event.examResolution?.source
    if (source === "manual-occurrence") {
      dismissWithUndo(event, "occurrence")
      return
    }
    const key = normalizeSubjectKey(event.originalTitle ?? event.title)
    const count = key ? (subjectCounts.get(key) ?? 0) : 0
    if (count > 1) {
      setScopeTargetKey(event.key)
      return
    }
    dismissWithUndo(event, "occurrence")
  }

  const handleRestore = (event: WorkspaceEvent) => {
    if (event.examResolution?.source === "dismissed-subject") {
      // Restoring a single row in the drawer adds an occurrence-level override
      // without silently clearing the subject-wide rule for other sessions.
      store.markExamByUid(event.uid)
    } else {
      store.clearExamByUid(event.uid)
    }
    toast.success("Examen rétabli pour cette séance")
  }

  return (
    <Box component="section" aria-label="Examens à venir">
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.5 }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <SchoolRounded
            aria-hidden
            sx={{ fontSize: 15, color: "primary.main" }}
          />
          <Typography variant="label" component="h2">
            Examens à venir
          </Typography>
        </Stack>
        {upcoming.length > 0 && (
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
          >
            {upcoming.length}
          </Typography>
        )}
      </Stack>

      {upcoming.length > 0 && (
        <Stack spacing={1}>
          {upcoming.map((event) => {
            const { start } = eventInterval(event)
            const badge = countdownLabel(start, now)
            return (
              <Box
                key={event.key}
                style={eventColorVars(event.color)}
                sx={[
                  eventVarsSx,
                  (theme) => {
                    const { palette } = theme.vars ?? theme
                    return {
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      borderRadius: `${theme.design.radius.sm}px`,
                      border: `1px solid ${palette.border.default}`,
                      borderInlineStart: "3px solid var(--ev-accent)",
                      bgcolor: palette.bg.surface,
                      pr: 0.5,
                    }
                  },
                ]}
              >
                <ButtonBase
                  onClick={() => onOpenEvent(event)}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: "left",
                    px: 2,
                    py: 1.25,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: 0.25,
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center", width: "100%", minWidth: 0 }}
                  >
                    <Box
                      component="span"
                      sx={{
                        flexShrink: 0,
                        px: 1,
                        borderRadius: 1,
                        fontSize: "0.6875rem",
                        fontWeight: 750,
                        lineHeight: "17px",
                        fontVariantNumeric: "tabular-nums",
                        bgcolor: "var(--ev-bg)",
                        color: "var(--ev-fg)",
                        border: "1px solid var(--ev-border)",
                      }}
                    >
                      {badge}
                    </Box>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {event.title}
                    </Typography>
                  </Stack>
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      fontSize: "0.7rem",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      width: "100%",
                    }}
                  >
                    {format(start, "EEE d MMM 'à' HH:mm", { locale: fr })}
                  </Typography>
                </ButtonBase>
                <Tooltip title="Ce n’est pas un examen">
                  <IconButton
                    size="small"
                    aria-label={`Retirer ${event.title} des examens`}
                    onClick={() => handleDismissClick(event)}
                    sx={{ color: "text.secondary" }}
                  >
                    <CloseRounded sx={{ fontSize: 15 }} />
                  </IconButton>
                </Tooltip>
              </Box>
            )
          })}
        </Stack>
      )}

      {scopeTargetEvent && scopeTargetCount > 1 && (
        <Box
          role="region"
          aria-label="Portée du retrait d’examen"
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              mt: 1.5,
              p: 2,
              borderRadius: `${theme.design.radius.sm}px`,
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.sunken,
            }
          }}
        >
          <Typography
            variant="caption"
            sx={{ fontWeight: 700, display: "block" }}
          >
            Retirer des examens ?
          </Typography>
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mb: 1.5 }}
          >
            « {scopeTargetEvent.title} » apparaît {scopeTargetCount} fois.
          </Typography>
          <Stack spacing={1}>
            <AppButton
              size="small"
              variant="soft"
              fullWidth
              onClick={() => dismissWithUndo(scopeTargetEvent, "occurrence")}
            >
              Juste cette séance
            </AppButton>
            <AppButton
              size="small"
              variant="soft"
              fullWidth
              onClick={() => dismissWithUndo(scopeTargetEvent, "subject")}
            >
              Toutes les séances de cette matière
            </AppButton>
            <AppButton
              size="small"
              variant="text"
              fullWidth
              onClick={() => setScopeTargetKey(null)}
            >
              Annuler
            </AppButton>
          </Stack>
        </Box>
      )}

      {dismissed.length > 0 && (
        <Box sx={{ mt: 1.5 }}>
          <ButtonBase
            aria-expanded={ignoredOpen}
            onClick={() => setIgnoredOpen((open) => !open)}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              py: 1,
              px: 1,
              borderRadius: 1,
              color: "text.secondary",
            }}
          >
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              Examens ignorés ({dismissed.length})
            </Typography>
            {ignoredOpen ? (
              <ExpandLessRounded sx={{ fontSize: 16 }} />
            ) : (
              <ExpandMoreRounded sx={{ fontSize: 16 }} />
            )}
          </ButtonBase>
          {ignoredOpen && (
            <Stack spacing={1} sx={{ mt: 0.5 }}>
              {dismissed.map((event) => (
                <Stack
                  key={event.key}
                  direction="row"
                  spacing={1}
                  sx={(theme) => {
                    const { palette } = theme.vars ?? theme
                    return {
                      alignItems: "center",
                      justifyContent: "space-between",
                      px: 1.5,
                      py: 1,
                      borderRadius: `${theme.design.radius.sm}px`,
                      border: `1px solid ${palette.border.default}`,
                    }
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {event.title}
                  </Typography>
                  <AppButton
                    size="small"
                    variant="text"
                    aria-label={`Rétablir ${event.title} dans les examens`}
                    onClick={() => handleRestore(event)}
                  >
                    Rétablir
                  </AppButton>
                </Stack>
              ))}
            </Stack>
          )}
        </Box>
      )}
    </Box>
  )
}
