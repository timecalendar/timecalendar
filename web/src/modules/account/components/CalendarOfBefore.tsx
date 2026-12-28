import EventAvailableRounded from "@mui/icons-material/EventAvailableRounded"
import { useTranslation } from "react-i18next"
import { RowCard, RowItem } from "@timecalendar/design/components"
import { useComesBack } from "../business/useComesBack"

/** Where the calendar that this browser held is, with the box unticked. */
export function CalendarOfBefore() {
  const { t } = useTranslation("account")
  return (
    useComesBack() && (
      <RowCard>
        <RowItem
          icon={<EventAvailableRounded />}
          title={t("joining.beforeTitle")}
          hint={t("joining.before")}
        />
      </RowCard>
    )
  )
}
