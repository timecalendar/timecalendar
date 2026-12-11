import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded"
import EventRounded from "@mui/icons-material/EventRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import StickyNote2Outlined from "@mui/icons-material/StickyNote2Outlined"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { useId, useState, type ReactNode } from "react"
import { toast } from "sonner"
import {
  AppButton,
  EventColorChip,
  ResponsiveSheet,
  StatusBadge,
} from "@/design/components"
import {
  eventInterval,
  formatDuration,
  formatLongDate,
  formatTimeRange,
} from "../helpers/dateHelpers"
import type { ExamOverrides } from "../helpers/examDetection"
import {
  EVENT_TYPE_LABELS,
  eventColorVars,
  eventVarsSx,
} from "../helpers/eventStyle"
import { exportIcs } from "../helpers/exportIcs"
import type { WorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { LinkifiedText } from "./LinkifiedText"

export type EventDetailSheetProps = {
  /** Kept after closing so the sheet does not empty during its exit. */
  event: WorkspaceEvent | null
  open: boolean
  onClose: () => void
  /** Local workspace actions (omitted on read-only `/c/$token` views). */
  store?: WorkspaceStore
  examOverrides?: ExamOverrides
  /** Number of synced occurrences sharing the event's raw feed title. */
  occurrenceCount?: number
  /** Opens the subject editor for this event's subject. */
  onCustomizeSubject?: (event: WorkspaceEvent) => void
}

function DetailRow({
  icon,
  children,
}: {
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
      <Box
        aria-hidden
        sx={{
          display: "flex",
          color: "text.secondary",
          pt: "2px",
          "& > svg": { fontSize: 20 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Stack>
  )
}

async function copyToClipboard(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copiée`)
  } catch {
    toast.error("Impossible de copier dans le presse-papiers")
  }
}

/** The details of one course, a dialog on desktop and a bottom sheet on phones. */
export function EventDetailSheet({
  event,
  open,
  onClose,
  store,
  examOverrides,
  occurrenceCount = 1,
  onCustomizeSubject,
}: EventDetailSheetProps) {
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={onClose}
      width={460}
      actions={
        event ? (
          <AppButton
            variant="soft"
            startIcon={<CalendarMonthRounded />}
            onClick={() =>
              exportIcs([event], {
                name: event.calendarName,
                filename: event.title,
              })
            }
          >
            Ajouter au calendrier (.ics)
          </AppButton>
        ) : undefined
      }
      title={
        event ? (
          <Stack direction="row" spacing={3} sx={{ alignItems: "stretch" }}>
            <Box
              aria-hidden
              style={eventColorVars(event.color)}
              sx={[
                eventVarsSx,
                {
                  width: 5,
                  flexShrink: 0,
                  borderRadius: 999,
                  backgroundColor: "var(--ev-accent)",
                },
              ]}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="span"
                variant="h3"
                sx={{
                  display: "block",
                  textDecoration: event.canceled ? "line-through" : undefined,
                  overflowWrap: "anywhere",
                }}
              >
                {event.title}
              </Typography>
              {event.originalTitle && event.originalTitle !== event.title && (
                <Typography
                  component="span"
                  variant="caption"
                  sx={{
                    display: "block",
                    color: "text.secondary",
                    fontWeight: 500,
                    mt: 0.5,
                  }}
                >
                  {event.originalTitle}
                </Typography>
              )}
            </Box>
          </Stack>
        ) : (
          ""
        )
      }
    >
      {event && (
        <EventDetailBody
          key={event.key}
          event={event}
          store={store}
          examOverrides={examOverrides}
          occurrenceCount={occurrenceCount}
          onCustomizeSubject={onCustomizeSubject}
        />
      )}
    </ResponsiveSheet>
  )
}

function EventDetailBody({
  event,
  store,
  examOverrides,
  occurrenceCount,
  onCustomizeSubject,
}: {
  event: WorkspaceEvent
  store?: WorkspaceStore
  examOverrides?: ExamOverrides
  occurrenceCount: number
  onCustomizeSubject?: (event: WorkspaceEvent) => void
}) {
  const [dismissScopeOpen, setDismissScopeOpen] = useState(false)
  const scopePanelId = useId()
  const { start, end } = eventInterval(event)
  const lastDay = new Date(end.getTime() - 1)
  const multiDay = start.toDateString() !== lastDay.toDateString()
  const rawTitle = event.originalTitle ?? event.title
  const resolution = event.examResolution

  const dismissAuto = (scope: "occurrence" | "subject") => {
    if (!store) return
    const snapshot = examOverrides
    if (scope === "subject") store.dismissExamBySubject(rawTitle, event.uid)
    else store.dismissExamByUid(event.uid)
    setDismissScopeOpen(false)
    toast("Retiré des examens", {
      action: snapshot
        ? {
            label: "Annuler",
            onClick: () => store.restoreExamOverrides(snapshot),
          }
        : undefined,
    })
  }

  return (
    <Stack spacing={4} sx={{ pb: 2 }}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
        <EventColorChip
          label={EVENT_TYPE_LABELS[event.type]}
          color={event.color}
        />
        {event.canceled && <StatusBadge label="Annulé" tone="danger" />}
        {resolution?.isOverridden && resolution.isExam && (
          <StatusBadge label="Examen · Par toi" tone="info" />
        )}
        {event.tags.map((tag, index) => (
          <EventColorChip
            key={`${tag.name}-${index}`}
            label={tag.name}
            color={tag.color}
          />
        ))}
      </Stack>

      {store && resolution && (
        <Box
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              p: 2.5,
              borderRadius: `${theme.design.radius.md}px`,
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.sunken,
            }
          }}
        >
          {!resolution.isExam && !resolution.isOverridden && (
            <Stack
              direction="row"
              spacing={2}
              sx={{ alignItems: "center", justifyContent: "space-between" }}
            >
              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignItems: "center" }}
              >
                <SchoolRounded
                  aria-hidden
                  sx={{ fontSize: 18, color: "text.secondary" }}
                />
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Évaluation ou partiel ?
                </Typography>
              </Stack>
              <AppButton
                size="small"
                variant="soft"
                onClick={() => {
                  store.markExamByUid(event.uid)
                  toast.success("Marqué comme examen")
                }}
              >
                Marquer examen
              </AppButton>
            </Stack>
          )}

          {!resolution.isExam && resolution.isOverridden && (
            <Stack spacing={1.5}>
              <Stack
                direction="row"
                spacing={2}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {resolution.source === "dismissed-subject"
                    ? "Jamais compté comme examen (par toi)"
                    : "Retiré des examens (par toi)"}
                </Typography>
                <AppButton
                  size="small"
                  variant="text"
                  onClick={() => {
                    if (resolution.source === "dismissed-subject") {
                      store.markExamByUid(event.uid)
                      toast.success("Séance marquée comme examen")
                    } else {
                      store.clearExamByUid(event.uid)
                      toast.success("Statut d’examen rétabli")
                    }
                  }}
                >
                  {resolution.source === "dismissed-subject"
                    ? "Juste cette séance"
                    : "Rétablir"}
                </AppButton>
              </Stack>
              {resolution.source === "dismissed-subject" && rawTitle.trim() && (
                <AppButton
                  size="small"
                  variant="soft"
                  onClick={() => {
                    store.clearExamBySubject(rawTitle, event.uid)
                    toast.success("Règle de matière rétablie")
                  }}
                >
                  Rétablir toute la matière
                </AppButton>
              )}
            </Stack>
          )}

          {resolution.isExam && resolution.source === "manual-occurrence" && (
            <Stack spacing={1.5}>
              <Stack
                direction="row"
                spacing={2}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  Marqué comme examen (cette séance)
                </Typography>
                <AppButton
                  size="small"
                  variant="text"
                  onClick={() => {
                    if (resolution.autoDetected) {
                      store.dismissExamByUid(event.uid)
                    } else {
                      store.clearExamByUid(event.uid)
                    }
                    toast("Retiré des examens")
                  }}
                >
                  Pas un examen
                </AppButton>
              </Stack>
              {rawTitle.trim() && (
                <AppButton
                  size="small"
                  variant="soft"
                  onClick={() => {
                    store.markExamBySubject(rawTitle, event.uid)
                    toast.success("Toutes les séances comptées comme examens")
                  }}
                >
                  Toujours pour cette matière
                </AppButton>
              )}
            </Stack>
          )}

          {resolution.isExam && resolution.source === "manual-subject" && (
            <Stack spacing={1.5}>
              <Stack
                direction="row"
                spacing={2}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  Toujours compté comme examen (par toi)
                </Typography>
                <AppButton
                  size="small"
                  variant="text"
                  onClick={() => {
                    store.dismissExamByUid(event.uid)
                    toast("Retiré des examens pour cette séance")
                  }}
                >
                  Pas cette séance
                </AppButton>
              </Stack>
              {rawTitle.trim() && (
                <AppButton
                  size="small"
                  variant="soft"
                  onClick={() => {
                    store.clearExamBySubject(rawTitle, event.uid)
                    toast("Règle d’examen réinitialisée pour la matière")
                  }}
                >
                  Réinitialiser pour toute la matière
                </AppButton>
              )}
            </Stack>
          )}

          {resolution.isExam && !resolution.isOverridden && (
            <Stack spacing={1.5}>
              <Stack
                direction="row"
                spacing={2}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {resolution.source === "keyword" && resolution.matchedKeyword
                    ? `Détecté via « ${resolution.matchedKeyword} »`
                    : "Détecté automatiquement comme examen"}
                </Typography>
                <AppButton
                  size="small"
                  variant="text"
                  aria-expanded={
                    occurrenceCount > 1 ? dismissScopeOpen : undefined
                  }
                  aria-controls={occurrenceCount > 1 ? scopePanelId : undefined}
                  onClick={() => {
                    if (occurrenceCount > 1) {
                      setDismissScopeOpen((open) => !open)
                    } else {
                      dismissAuto("occurrence")
                    }
                  }}
                >
                  Pas un examen
                </AppButton>
              </Stack>
              {dismissScopeOpen && (
                <Stack id={scopePanelId} spacing={1}>
                  <AppButton
                    size="small"
                    variant="soft"
                    fullWidth
                    onClick={() => dismissAuto("occurrence")}
                  >
                    Juste cette séance
                  </AppButton>
                  <AppButton
                    size="small"
                    variant="soft"
                    fullWidth
                    onClick={() => dismissAuto("subject")}
                  >
                    Toutes les {occurrenceCount} séances « {event.title} »
                  </AppButton>
                </Stack>
              )}
            </Stack>
          )}
        </Box>
      )}

      <DetailRow icon={<AccessTimeRounded />}>
        <Typography sx={{ fontWeight: 600 }}>
          {multiDay
            ? `${formatLongDate(start)} – ${formatLongDate(lastDay)}`
            : formatLongDate(start)}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {event.allDay
            ? "Toute la journée"
            : `${formatTimeRange(start, end)} · ${formatDuration(start, end)}`}
        </Typography>
      </DetailRow>

      {event.location && (
        <DetailRow icon={<PlaceOutlined />}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
              {event.location}
            </Typography>
            <Tooltip title="Copier la salle">
              <IconButton
                size="small"
                aria-label={`Copier la salle ${event.location}`}
                onClick={() =>
                  void copyToClipboard(event.location ?? "", "Salle")
                }
              >
                <ContentCopyRounded sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </DetailRow>
      )}

      {event.teachers.length > 0 && (
        <DetailRow icon={<PersonOutlineRounded />}>
          <Typography>{event.teachers.join(", ")}</Typography>
        </DetailRow>
      )}

      {event.subjectNote && (
        <DetailRow icon={<StickyNote2Outlined />}>
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mb: 0.25 }}
          >
            Note de la matière (locale)
          </Typography>
          <Typography
            variant="body2"
            component="div"
            sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}
          >
            <LinkifiedText text={event.subjectNote} />
          </Typography>
        </DetailRow>
      )}

      {event.description && (
        <DetailRow icon={<NotesRounded />}>
          <Typography
            variant="body2"
            component="div"
            sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}
          >
            <LinkifiedText text={event.description} />
          </Typography>
        </DetailRow>
      )}

      {onCustomizeSubject && (
        <ButtonBase
          onClick={() => onCustomizeSubject(event)}
          style={eventColorVars(event.color)}
          sx={[
            eventVarsSx,
            (theme) => {
              const { palette } = theme.vars ?? theme
              return {
                display: "flex",
                alignItems: "center",
                gap: 2.5,
                width: "100%",
                textAlign: "left",
                px: 3,
                py: 2,
                borderRadius: `${theme.design.radius.md}px`,
                border: `1px solid ${palette.border.default}`,
                bgcolor: palette.bg.sunken,
                "&:hover": { bgcolor: palette.bg.surface },
                "&.Mui-focusVisible": {
                  outline: `2px solid ${palette.border.focus}`,
                  outlineOffset: 2,
                },
              }
            },
          ]}
        >
          <PaletteOutlined
            aria-hidden
            sx={{ fontSize: 18, color: "var(--ev-accent)" }}
          />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Personnaliser la matière
            </Typography>
            <Typography
              variant="caption"
              sx={{
                color: "text.secondary",
                display: "block",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              Couleur, nom, emoji et note · toutes les séances
            </Typography>
          </Box>
          <ChevronRightRounded
            aria-hidden
            sx={{ fontSize: 18, color: "text.secondary" }}
          />
        </ButtonBase>
      )}

      <DetailRow icon={<EventRounded />}>
        <EventColorChip
          label={event.calendarName}
          color={event.calendarColor}
        />
      </DetailRow>
    </Stack>
  )
}
