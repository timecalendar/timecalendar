import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { SxProps, Theme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import { memo } from "react"
import { useTranslation } from "react-i18next"
import { StatusBadge } from "@timecalendar/design/components"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"
import { cutTitle } from "../../business/longTitles"
import type { DistinctSubject } from "../../business/subjectOverrides"

const ellipsis = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

const rowSx: SxProps<Theme> = [
  eventVarsSx,
  (theme) => {
    const { palette } = theme.vars ?? theme
    return {
      display: "flex",
      alignItems: "center",
      gap: 2.5,
      width: "100%",
      minHeight: 62,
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
]

const dotSx = {
  width: 12,
  height: 12,
  borderRadius: "50%",
  flexShrink: 0,
  backgroundColor: "var(--ev-accent)",
} as const

const bodySx = { flex: 1, minWidth: 0 } as const
const titleSx = { ...ellipsis, fontWeight: 700 } as const
const subtitleSx = {
  ...ellipsis,
  color: "text.secondary",
  display: "block",
} as const
const chevronSx = {
  color: "text.secondary",
  fontSize: 18,
  flexShrink: 0,
} as const

/** One subject: its colour, display title, original title and sessions. */
export const SubjectRowUI = memo(function SubjectRowUI({
  subject,
  onSelect,
}: {
  subject: DistinctSubject
  onSelect: (subject: DistinctSubject) => void
}) {
  const { t } = useTranslation("calendar")
  const rawTitle = cutTitle(subject.rawTitle)
  const sessions = t("subjects.row.sessions", { count: subject.occurrences })
  return (
    <ButtonBase
      onClick={() => onSelect(subject)}
      style={eventColorVars(subject.effectiveColor)}
      sx={rowSx}
    >
      <Box aria-hidden sx={dotSx} />
      <Box sx={bodySx}>
        <Typography variant="body2" sx={titleSx}>
          {subject.displayTitle}
        </Typography>
        <Typography variant="caption" sx={subtitleSx}>
          {subject.displayTitle !== rawTitle
            ? t("subjects.row.renamed", { rawTitle, sessions })
            : sessions}
        </Typography>
      </Box>
      {subject.examRule === "forced" && (
        <StatusBadge label={t("subjects.row.exam")} tone="info" />
      )}
      <ChevronRightRounded aria-hidden sx={chevronSx} />
    </ButtonBase>
  )
})
