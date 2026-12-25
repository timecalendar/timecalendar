import CircularProgress from "@mui/material/CircularProgress"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

/** The calendar stays usable meanwhile, and the sheet can be closed. */
export function JoinRunningUI() {
  const { t } = useTranslation("account")
  return (
    <Stack
      direction="row"
      spacing={3}
      role="status"
      sx={{ alignItems: "center" }}
    >
      <CircularProgress size={24} aria-hidden />
      <Typography>{t("joining.running")}</Typography>
    </Stack>
  )
}
