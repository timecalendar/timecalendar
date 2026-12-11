import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Chip from "@mui/material/Chip"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

export type SearchToolbarUIProps = {
  hasQuery: boolean
  examsOnly: boolean
  onToggleExamsOnly: () => void
  status: string
}

/** The results heading, the exams filter and the live result count. */
export function SearchToolbarUI({
  hasQuery,
  examsOnly,
  onToggleExamsOnly,
  status,
}: SearchToolbarUIProps) {
  const { t } = useTranslation("calendar")
  const upcomingHeading = examsOnly
    ? t("search.upcomingExams")
    : t("search.upcomingCourses")
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        px: 4,
        pt: 3,
        pb: 1,
        flexShrink: 0,
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <Typography variant="label" component="h2">
          {hasQuery ? t("search.results") : upcomingHeading}
        </Typography>
        <Chip
          size="small"
          icon={<SchoolRounded sx={{ fontSize: 14 }} />}
          label={t("search.examsFilter")}
          variant={examsOnly ? "filled" : "outlined"}
          color={examsOnly ? "primary" : "default"}
          aria-pressed={examsOnly}
          onClick={onToggleExamsOnly}
          sx={{ height: 22, fontSize: "0.7rem", fontWeight: 700 }}
        />
      </Stack>
      <Typography
        variant="caption"
        role="status"
        aria-live="polite"
        sx={{ color: "text.secondary" }}
      >
        {status}
      </Typography>
    </Box>
  )
}
