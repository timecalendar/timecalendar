import Alert from "@mui/material/Alert"
import Button from "@mui/material/Button"
import { useTranslation } from "react-i18next"

/** Keeps the import of a school calendar at hand above personal events only. */
export function NoCalendarNoticeUI({
  onAddCalendar,
}: {
  onAddCalendar: () => void
}) {
  const { t } = useTranslation("calendar")
  return (
    <Alert
      severity="info"
      role="note"
      sx={{
        flexShrink: 0,
        borderRadius: 0,
        // Phones: the button goes under the text rather than squeeze it.
        flexWrap: { xs: "wrap", sm: "nowrap" },
        "& .MuiAlert-message": { flex: { xs: "1 1 200px", sm: "0 1 auto" } },
      }}
      action={
        <Button
          color="inherit"
          size="small"
          aria-haspopup="dialog"
          onClick={onAddCalendar}
          sx={{ whiteSpace: "nowrap" }}
        >
          {t("personalEvents.addCalendar")}
        </Button>
      }
    >
      {t("personalEvents.noCalendar")}
    </Alert>
  )
}
