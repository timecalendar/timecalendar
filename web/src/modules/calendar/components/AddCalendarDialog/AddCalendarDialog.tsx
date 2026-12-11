import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useWorkspaceStore } from "../../store/calendarStore"
import {
  isCalendarLimitReached,
  MAX_CALENDARS,
} from "../../store/workspaceReducers"
import type { AddCalendarTab } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { IcalImport } from "./IcalImport"
import { SchoolTab } from "./SchoolTab"
import { SharedImport } from "./SharedImport"

export type AddCalendarDialogProps = {
  open: boolean
  onClose: () => void
  onAdded: CalendarAddedHandler
  initialTab?: AddCalendarTab
  /** Prefills the shared-link tab (a `/c/<token>` link was opened). */
  initialShared?: string
}

const TABS: readonly AddCalendarTab[] = ["school", "ical", "shared"]

/** Adds a calendar from a school's groups, an iCal link or a shared link. */
export function AddCalendarDialog({
  open,
  onClose,
  onAdded,
  initialTab = "school",
  initialShared = "",
}: AddCalendarDialogProps) {
  const { t } = useTranslation("calendar")
  const [tab, setTab] = useState<AddCalendarTab>(initialTab)
  const tabsId = useId()
  const limitReached = useWorkspaceStore(isCalendarLimitReached)

  const done: CalendarAddedHandler = (calendar, synced) => {
    toast.success(t("addCalendar.added", { name: calendar.name }))
    onAdded(calendar, synced)
    onClose()
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("addCalendar.title")}
      width={560}
    >
      {limitReached ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("addCalendar.limitReached", { max: MAX_CALENDARS })}
        </Alert>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={(_, value: AddCalendarTab) => setTab(value)}
            variant="fullWidth"
            aria-label={t("addCalendar.tabsLabel")}
            sx={{ mb: 4, borderBottom: 1, borderColor: "divider" }}
          >
            {TABS.map((item) => (
              <Tab
                key={item}
                value={item}
                label={t(`addCalendar.tabs.${item}`)}
                id={`${tabsId}-${item}`}
                aria-controls={`${tabsId}-panel`}
              />
            ))}
          </Tabs>
          <Box
            role="tabpanel"
            id={`${tabsId}-panel`}
            aria-labelledby={`${tabsId}-${tab}`}
            sx={{ minHeight: 280, pb: 2 }}
          >
            {tab === "school" && <SchoolTab onDone={done} />}
            {tab === "ical" && <IcalImport onDone={done} />}
            {tab === "shared" && (
              <SharedImport onDone={done} initialValue={initialShared} />
            )}
          </Box>
        </>
      )}
    </ResponsiveSheet>
  )
}
