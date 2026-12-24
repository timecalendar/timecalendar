import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import Typography from "@mui/material/Typography"
import { useId, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useFormActions, useWorkspaceStore } from "../../store/calendarStore"
import {
  isCalendarLimitReached,
  MAX_CALENDARS,
} from "../../store/workspaceDefaults"
import type { AddCalendarTab, SavedCalendar } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { IcalImport } from "./IcalImport"
import { ImportTargetContext } from "./replacedCalendar"
import { SchoolTab } from "./SchoolTab"

export type AddCalendarDialogProps = {
  open: boolean
  onClose: () => void
  onAdded: CalendarAddedHandler
  initialTab?: AddCalendarTab
  /** The missing calendar to add again, instead of a new one. */
  replaces?: SavedCalendar | null
}

const TABS: readonly AddCalendarTab[] = ["school", "ical"]

/** Adds a calendar from a school's groups or an iCal link. */
export function AddCalendarDialog({
  open,
  onClose,
  onAdded,
  initialTab = "school",
  replaces = null,
}: AddCalendarDialogProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [tab, setTab] = useState<AddCalendarTab>(initialTab)
  const tabsId = useId()
  const actions = useFormActions()
  const target = useMemo(
    () => ({ replaced: replaces, actions }),
    [replaces, actions],
  )
  // One added again takes the place of the old one.
  const limitReached =
    useWorkspaceStore(isCalendarLimitReached) && replaces === null

  const done: CalendarAddedHandler = (calendar, synced, undo) => {
    toast.success(
      savedMessage(t("addCalendar.added", { name: calendar.name })),
      // The wrong link would lose the last classes of the missing one.
      replaces && undo
        ? {
            action: {
              label: t("missingCalendar.undo"),
              onClick: () => void undo(),
            },
          }
        : undefined,
    )
    onAdded(calendar, synced)
    onClose()
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={
        replaces
          ? t("missingCalendar.dialogTitle", { name: replaces.name })
          : t("addCalendar.title")
      }
      width={560}
    >
      {limitReached ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("addCalendar.limitReached", { max: MAX_CALENDARS })}
        </Alert>
      ) : (
        <ImportTargetContext value={target}>
          {replaces && (
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 3 }}>
              {t("missingCalendar.dialogBody")}
            </Typography>
          )}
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
          </Box>
        </ImportTargetContext>
      )}
    </ResponsiveSheet>
  )
}
