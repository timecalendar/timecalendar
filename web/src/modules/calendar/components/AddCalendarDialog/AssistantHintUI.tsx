import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import Alert from "@mui/material/Alert"
import Link from "@mui/material/Link"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

/** Points to the step-by-step export assistant for the school's tool. */
export function AssistantHintUI({
  tool,
  href,
}: {
  /** The school's export tool (ADE, Celcat…), when known. */
  tool: string | undefined
  href: string
}) {
  const { t } = useTranslation("calendar")
  return (
    <Alert severity="info" icon={false}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
        {tool
          ? t("addCalendar.assistant.usesTool", { tool })
          : t("addCalendar.assistant.getLink")}
      </Typography>
      <Typography variant="body2">
        {t("addCalendar.assistant.instructions")}
      </Typography>
      <Link
        href={href}
        target="_blank"
        rel="noopener"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 1,
          mt: 2,
          fontWeight: 650,
        }}
      >
        {t("addCalendar.assistant.open")}
        <OpenInNewRounded sx={{ fontSize: 16 }} aria-hidden />
      </Link>
    </Alert>
  )
}
