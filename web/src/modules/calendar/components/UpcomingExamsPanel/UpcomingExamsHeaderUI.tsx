import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

/** "Examens à venir" and how many there are. */
export function UpcomingExamsHeaderUI({ count }: { count: number }) {
  const { t } = useTranslation("calendar")
  return (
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
          {t("exams.title")}
        </Typography>
      </Stack>
      {count > 0 && (
        <Typography
          variant="caption"
          sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
        >
          {count}
        </Typography>
      )}
    </Stack>
  )
}
