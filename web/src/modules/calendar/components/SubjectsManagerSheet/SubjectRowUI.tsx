import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { StatusBadge } from "@/design/components"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import type { DistinctSubject } from "../../business/subjectOverrides"

const ellipsis = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

const sessionsLabel = (occurrences: number) =>
  occurrences > 0
    ? `${occurrences} séance${occurrences > 1 ? "s" : ""}`
    : "Absent du calendrier actuel"

/** One subject: its colour, display title, original title and sessions. */
export function SubjectRowUI({
  subject,
  onSelect,
}: {
  subject: DistinctSubject
  onSelect: () => void
}) {
  return (
    <ButtonBase
      onClick={onSelect}
      style={eventColorVars(subject.effectiveColor)}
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
            bgcolor: palette.bg.surface,
            transition: "background-color 120ms ease",
            "&:hover": { bgcolor: palette.bg.sunken },
            "&.Mui-focusVisible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 2,
            },
          }
        },
      ]}
    >
      <Box
        aria-hidden
        sx={{
          width: 12,
          height: 12,
          borderRadius: "50%",
          flexShrink: 0,
          backgroundColor: "var(--ev-accent)",
        }}
      />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ ...ellipsis, fontWeight: 700 }}>
          {subject.displayTitle}
        </Typography>
        <Typography
          variant="caption"
          sx={{ ...ellipsis, color: "text.secondary", display: "block" }}
        >
          {subject.displayTitle !== subject.rawTitle
            ? `${subject.rawTitle} (${sessionsLabel(subject.occurrences)})`
            : sessionsLabel(subject.occurrences)}
        </Typography>
      </Box>
      {subject.examRule === "forced" && (
        <StatusBadge label="Examen" tone="info" />
      )}
      <ChevronRightRounded
        aria-hidden
        sx={{ color: "text.secondary", fontSize: 18, flexShrink: 0 }}
      />
    </ButtonBase>
  )
}
