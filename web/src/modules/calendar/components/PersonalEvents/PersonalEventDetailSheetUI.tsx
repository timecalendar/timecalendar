import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import EditOutlined from "@mui/icons-material/EditOutlined"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import type { WorkspaceEvent } from "../../types"
import { EventBadgesUI } from "../EventDetailSheet/EventBadgesUI"
import { EventDetailTitleUI } from "../EventDetailSheet/EventDetailTitleUI"
import { EventInfoRowsUI } from "../EventDetailSheet/EventInfoRowsUI"

export type PersonalEventDetailSheetUIProps = {
  /** Kept after closing so the sheet does not empty during its exit. */
  event: WorkspaceEvent | null
  open: boolean
  onClose: () => void
  onEdit: () => void
  onRemove: () => void
  isNarrow?: boolean
  /** The tasks of the event. */
  tasks?: ReactNode
}

/** The details of an event of the student's own. */
export function PersonalEventDetailSheetUI({
  event,
  open,
  onClose,
  onEdit,
  onRemove,
  isNarrow = false,
  tasks,
}: PersonalEventDetailSheetUIProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={onClose}
      width={460}
      title={event ? <EventDetailTitleUI event={event} /> : ""}
      actions={
        // Both write one event, which on a date of a series is not what the student sees.
        event?.repeat ? undefined : (
          <>
            <AppButton
              variant="text"
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={onRemove}
            >
              {t("personalEvents.remove")}
            </AppButton>
            <AppButton startIcon={<EditOutlined />} onClick={onEdit}>
              {t("personalEvents.edit")}
            </AppButton>
          </>
        )
      }
    >
      {event && (
        <Stack spacing={4} sx={{ pb: 2 }}>
          <EventBadgesUI event={event} />
          <EventInfoRowsUI event={event} isNarrow={isNarrow} />
          {tasks}
          {account && event.personalId && (
            <account.AccountItemNotice
              kind="personalEvent"
              id={event.personalId}
            />
          )}
        </Stack>
      )}
    </ResponsiveSheet>
  )
}
