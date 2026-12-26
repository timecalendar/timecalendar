import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import type { ClassCopy } from "@timecalendar/client-core/classes"
import { formatClassDate } from "../../business/dateHelpers"

export type GoneExamsUIProps = {
  exams: readonly ClassCopy[]
  onRemove: (exam: ClassCopy) => void
}

/** The exams the student marked and that the timetable no longer has. */
export function GoneExamsUI({ exams, onRemove }: GoneExamsUIProps) {
  const { t } = useTranslation("calendar")
  const titleId = useId()
  return (
    <Box sx={{ mt: 3 }}>
      <Typography
        id={titleId}
        variant="caption"
        component="h3"
        sx={{ color: "text.secondary", fontWeight: 600, px: 1 }}
      >
        {t("exams.gone")}
      </Typography>
      <Typography
        variant="caption"
        component="p"
        sx={{ color: "text.secondary", px: 1 }}
      >
        {t("exams.goneHint")}
      </Typography>
      <Stack
        component="ul"
        aria-labelledby={titleId}
        spacing={1}
        sx={{ listStyle: "none", m: 0, mt: 1, p: 0 }}
      >
        {exams.map((exam) => (
          <Stack
            key={`${exam.uid} ${exam.titleKey} ${exam.start}`}
            component="li"
            direction="row"
            sx={(theme) => {
              const { palette } = theme.vars ?? theme
              return {
                alignItems: "center",
                pl: 3,
                pr: 1,
                py: 1,
                borderRadius: `${theme.design.radius.sm}px`,
                border: `1px solid ${palette.border.default}`,
              }
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="caption"
                component="p"
                sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
              >
                {exam.title.trim()}
              </Typography>
              <Typography
                variant="caption"
                component="p"
                sx={{ color: "text.secondary" }}
              >
                {formatClassDate(exam)}
              </Typography>
            </Box>
            <IconButton
              size="small"
              aria-label={t("exams.removeLabel", {
                title: exam.title.trim(),
                date: formatClassDate(exam),
              })}
              onClick={() => onRemove(exam)}
            >
              <CloseRounded sx={{ fontSize: 16 }} />
            </IconButton>
          </Stack>
        ))}
      </Stack>
    </Box>
  )
}
