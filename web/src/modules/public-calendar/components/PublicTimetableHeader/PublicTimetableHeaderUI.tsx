import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import { formatUpdatedAt } from "../../business/formatUpdatedAt"
import type { PublicTimetableActions } from "./publicTimetableActions"
import { PublicTimetableActionsUI } from "./PublicTimetableActionsUI"
import { PublicTimetableIdentityUI } from "./PublicTimetableIdentityUI"
import {
  PublicTimetablePeriodBarUI,
  type PublicTimetablePeriodBarUIProps,
} from "./PublicTimetablePeriodBarUI"

export type PublicTimetableHeaderUIProps = PublicTimetablePeriodBarUIProps &
  PublicTimetableActions & {
    name: string
    schoolName: string | null
    /** ISO instant of the timetable's last update. */
    updatedAt: string | null
    now: Date
  }

/** The chrome of the public timetable: identity, navigation, views, actions. */
export function PublicTimetableHeaderUI({
  mobile,
  name,
  schoolName,
  updatedAt,
  now,
  onOpenInWebApp,
  onSearch,
  onShowShortcuts,
  onPrint,
  onCopyLink,
  ...periodBar
}: PublicTimetableHeaderUIProps) {
  const { t, i18n } = useTranslation("publicCalendar")
  return (
    <Box
      component="header"
      sx={{
        flexShrink: 0,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 1, md: 2 },
          minHeight: { xs: 56, md: 64 },
          px: { xs: 2, md: 4 },
        }}
      >
        <PublicTimetableIdentityUI
          mobile={mobile}
          name={name}
          schoolName={schoolName}
          updated={
            updatedAt ? formatUpdatedAt(updatedAt, now, t, i18n.language) : null
          }
        />
        <PublicTimetableActionsUI
          mobile={mobile}
          onOpenInWebApp={onOpenInWebApp}
          onSearch={onSearch}
          onShowShortcuts={onShowShortcuts}
          onPrint={onPrint}
          onCopyLink={onCopyLink}
        />
      </Box>
      <PublicTimetablePeriodBarUI mobile={mobile} {...periodBar} />
    </Box>
  )
}
