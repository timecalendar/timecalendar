import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import EditOutlined from "@mui/icons-material/EditOutlined"
import Stack from "@mui/material/Stack"
import Box from "@mui/material/Box"
import type { ReactNode, Ref } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import type { WorkspaceEvent } from "../../types"
import { EventBadgesUI } from "../EventDetailSheet/EventBadgesUI"
import { EventDetailTitleUI } from "../EventDetailSheet/EventDetailTitleUI"
import { EventInfoRowsUI } from "../EventDetailSheet/EventInfoRowsUI"
import type { SheetPage } from "./useSeriesQuestion"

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
  /** What is asked before the event is deleted, in place of its details. */
  question?: SheetPage | null
  removeRef?: Ref<HTMLButtonElement>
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
  question = null,
  removeRef,
}: PersonalEventDetailSheetUIProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
  // Nobody can say what a change would do to a rule that this version does not know.
  const canEdit = !event?.repeat || event.repeat.rule !== null
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={question ? question.onBack : onClose}
      width={460}
      title={
        question
          ? question.title
          : event && <EventDetailTitleUI event={event} />
      }
      actions={
        question ? (
          question.actions
        ) : (
          <>
            <AppButton
              ref={removeRef}
              variant="text"
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={onRemove}
            >
              {t("personalEvents.remove")}
            </AppButton>
            {canEdit && (
              <AppButton startIcon={<EditOutlined />} onClick={onEdit}>
                {t("personalEvents.edit")}
              </AppButton>
            )}
          </>
        )
      }
    >
      {question?.children}
      {event && (
        // Still there under the question: what is typed in it is not lost.
        <Box hidden={question !== null}>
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
        </Box>
      )}
    </ResponsiveSheet>
  )
}
