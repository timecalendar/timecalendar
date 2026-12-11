import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import { useId, useState } from "react"
import { toast } from "sonner"
import { ResponsiveSheet } from "@/design/components"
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

const TABS: { value: AddCalendarTab; label: string }[] = [
  { value: "school", label: "Établissement" },
  { value: "ical", label: "Lien iCal" },
  { value: "shared", label: "Lien partagé" },
]

/** Adds a calendar from a school's groups, an iCal link or a shared link. */
export function AddCalendarDialog({
  open,
  onClose,
  onAdded,
  initialTab = "school",
  initialShared = "",
}: AddCalendarDialogProps) {
  const [tab, setTab] = useState<AddCalendarTab>(initialTab)
  const tabsId = useId()
  const limitReached = useWorkspaceStore(isCalendarLimitReached)

  const done: CalendarAddedHandler = (calendar, synced) => {
    toast.success(`« ${calendar.name} » ajouté`)
    onAdded(calendar, synced)
    onClose()
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title="Ajouter un calendrier"
      width={560}
    >
      {limitReached ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Vous avez atteint la limite de {MAX_CALENDARS} calendriers
          synchronisés. Supprimez-en un dans la barre latérale pour en ajouter
          un nouveau.
        </Alert>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={(_, value: AddCalendarTab) => setTab(value)}
            variant="fullWidth"
            aria-label="Source du calendrier"
            sx={{ mb: 4, borderBottom: 1, borderColor: "divider" }}
          >
            {TABS.map((item) => (
              <Tab
                key={item.value}
                value={item.value}
                label={item.label}
                id={`${tabsId}-${item.value}`}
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
