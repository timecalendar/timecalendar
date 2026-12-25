import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import Typography from "@mui/material/Typography"
import { useId, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import { useSavedMessage } from "../../business/useSavedMessage"
import { useWorkspaceStore } from "../../store/calendarStore"
import {
  isCalendarLimitReached,
  MAX_CALENDARS,
} from "../../store/workspaceDefaults"
import type { AddCalendarTab, SavedCalendar } from "../../types"
import type { CalendarAddedHandler } from "./addCalendarTab"
import {
  type FailedImport,
  FailedImportContext,
  planOf,
} from "../LinkRecovery/failedImport"
import { LinkRecovery } from "../LinkRecovery/LinkRecovery"
import { RecoveryActions } from "../LinkRecovery/RecoveryActions"
import { useRecoveryTexts } from "../LinkRecovery/useRecoveryTexts"
import { ReplacedCalendarContext } from "./replacedCalendar"
import { IcalImport } from "./IcalImport"
import { SchoolTab } from "./SchoolTab"

export type AddCalendarDialogProps = {
  open: boolean
  onClose: () => void
  onAdded: CalendarAddedHandler
  /** What is left to a student whose school gives no link. */
  onNewEvent: () => void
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
  onNewEvent,
  initialTab = "school",
  replaces = null,
}: AddCalendarDialogProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [tab, setTab] = useState<AddCalendarTab>(initialTab)
  const [last, setLast] = useState<FailedImport | null>(null)
  const [repairing, setRepairing] = useState(false)
  const failed = repairing ? last : null
  // For this failure only: after the next one, the page comes first again.
  const [pasteReadyFor, setPasteReadyFor] = useState<FailedImport | null>(null)
  const pasteReady = pasteReadyFor === failed
  const recoveryTexts = useRecoveryTexts()
  const sheet = useRef<HTMLElement>(null)
  const tabsId = useId()
  // One added again takes the place of the old one.
  const limitReached =
    useWorkspaceStore(isCalendarLimitReached) && replaces === null

  // The new explanation starts at the top, wherever the last one was left.
  useLayoutEffect(() => {
    if (sheet.current) sheet.current.scrollTop = 0
  }, [failed])

  const onFailed = (failure: FailedImport) => {
    setLast(failure)
    setRepairing(true)
  }
  const goBack = () => setRepairing(false)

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

  const title = replaces
    ? t("missingCalendar.dialogTitle", { name: replaces.name })
    : t("addCalendar.title")

  return (
    <ReplacedCalendarContext value={replaces}>
      <FailedImportContext value={{ last, onFailed, isOpen: open }}>
        <ResponsiveSheet
          open={open}
          onClose={onClose}
          title={
            failed ? recoveryTexts.reasons[planOf(failed).words].title : title
          }
          onBack={failed ? goBack : undefined}
          scrollRef={sheet}
          width={560}
          actions={
            failed && (
              <RecoveryActions
                failed={failed}
                pasteReady={pasteReady}
                onDone={done}
                onOtherGroups={goBack}
              />
            )
          }
        >
          {limitReached ? (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("addCalendar.limitReached", { max: MAX_CALENDARS })}
            </Alert>
          ) : (
            <>
              {failed && (
                <LinkRecovery
                  failed={failed}
                  pasteReady={pasteReady}
                  onPasteReady={() => setPasteReadyFor(failed)}
                  onAddByHand={() => {
                    onClose()
                    onNewEvent()
                  }}
                />
              )}
              {/* Hidden and not removed: "back" finds the school and the name. */}
              <Box hidden={failed !== null}>
                {replaces && (
                  <Typography
                    variant="body2"
                    sx={{ color: "text.secondary", mb: 3 }}
                  >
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
              </Box>
            </>
          )}
        </ResponsiveSheet>
      </FailedImportContext>
    </ReplacedCalendarContext>
  )
}
