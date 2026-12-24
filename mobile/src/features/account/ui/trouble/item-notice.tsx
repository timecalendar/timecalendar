import type { SubjectKey } from "@timecalendar/client-core/subjects"
import {
  getSubjectRecordId,
  type RecordRef,
} from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import type { StyleProp, TextStyle } from "react-native"

import { ThemedText } from "@/design"
import { isTooLong } from "@/features/account/data/refused"
import { useRefused } from "@/features/account/data/use-client-list"

export type AccountItem =
  | { readonly kind: "personalEvent" | "task"; readonly id: string }
  | { readonly kind: "subject"; readonly subject: SubjectKey }

const toRef = (item: AccountItem): RecordRef => ({
  kind: item.kind,
  record:
    item.kind === "subject"
      ? (getSubjectRecordId(item.subject) ?? "")
      : item.id.trim(),
})

/** Where an item is edited, when the account refused it. Nothing otherwise. */
export function AccountItemNotice({
  item,
  style,
}: {
  item: AccountItem
  style?: StyleProp<TextStyle>
}) {
  const { t } = useTranslation()
  const { kind, record } = toRef(item)
  const refused = useRefused()?.find(
    (one) => one.kind === kind && one.record === record,
  )
  if (!refused) return null
  return (
    <ThemedText
      type="footnote"
      tone="secondary"
      style={style}
      testID="account-item-notice"
    >
      {t(
        isTooLong(refused)
          ? "account.leaving.refused.tooLong"
          : "account.trouble.notSynced",
      )}
    </ThemedText>
  )
}
