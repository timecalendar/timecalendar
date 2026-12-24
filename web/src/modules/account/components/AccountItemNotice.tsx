import Typography from "@mui/material/Typography"
import { getSubjectRecordId } from "@timecalendar/client-core/sync"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { useTranslation } from "react-i18next"
import { isTooLong } from "../business/refusedItems"
import { readRefused, useClientList } from "../business/useClientList"

export type AccountItemNoticeProps =
  | { kind: "subject"; subject: SubjectKey }
  | { kind: "personalEvent" | "task" | "calendar"; id: string }

/** On an item that is too long for the account, and on no other. */
export function AccountItemNotice(props: AccountItemNoticeProps) {
  const { t } = useTranslation("account")
  const record =
    props.kind === "subject" ? getSubjectRecordId(props.subject) : props.id
  const isRefused = useClientList(readRefused).some(
    (item) =>
      item.kind === props.kind && item.record === record && isTooLong(item),
  )
  if (!isRefused) return null
  return (
    <Typography variant="body2" sx={{ color: "text.secondary" }}>
      {t("tooLong.hint")}
    </Typography>
  )
}
