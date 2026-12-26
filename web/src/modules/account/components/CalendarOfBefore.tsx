import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { useComesBack } from "../business/useComesBack"

/** Where the calendar that this browser held is, with the box unticked. */
export function CalendarOfBefore() {
  const { t } = useTranslation("account")
  return useComesBack() && <Typography>{t("joining.before")}</Typography>
}
