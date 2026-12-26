import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded"
import EditCalendarRounded from "@mui/icons-material/EditCalendarRounded"
import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import Stack from "@mui/material/Stack"
import { ChoiceUI } from "./ChoiceUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** What is left when no link of this school works. */
export function WithoutLinkUI({
  onAddByHand,
  onCopyMessage,
}: {
  onAddByHand: () => void
  /** Missing while the school may still answer. */
  onCopyMessage?: () => void
}) {
  const { noLink } = useRecoveryTexts()
  return (
    <Stack spacing={3}>
      <ChoiceUI
        icon={<EditCalendarRounded />}
        action={<ChevronRightRounded />}
        title={noLink.addByHand}
        body={noLink.addByHandBody}
        onClick={onAddByHand}
      />
      {onCopyMessage && (
        <ChoiceUI
          icon={<MailOutlineRounded />}
          action={<ContentCopyRounded fontSize="small" />}
          title={noLink.copyMessage}
          body={noLink.copyMessageBody}
          onClick={onCopyMessage}
        />
      )}
    </Stack>
  )
}
