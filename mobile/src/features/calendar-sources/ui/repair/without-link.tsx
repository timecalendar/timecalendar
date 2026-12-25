import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"

import { useRecoveryTexts } from "./use-recovery-texts"

/** What is left when no link of this school works. */
export function WithoutLink({
  disabled,
  onAddByHand,
  onSendMessage,
}: {
  disabled: boolean
  onAddByHand: () => void
  /** Missing while the school may still answer. */
  onSendMessage?: () => void
}) {
  const { noLink } = useRecoveryTexts()
  const { t } = useTranslation()
  return (
    <ListSection testID="repair-link-without">
      <ListRow
        testID="repair-link-by-hand"
        label={noLink.addByHand}
        subtitle={noLink.addByHandBody}
        leading={{
          icon: { ios: "calendar.badge.plus", android: "edit_calendar" },
        }}
        trailing="chevron"
        disabled={disabled}
        onPress={onAddByHand}
      />
      {onSendMessage ? (
        <ListRow
          testID="repair-link-message"
          label={t("calendarSources.repair.sendMessage")}
          subtitle={noLink.copyMessageBody}
          leading={{ icon: { ios: "envelope", android: "mail" } }}
          trailing="chevron"
          disabled={disabled}
          onPress={onSendMessage}
        />
      ) : null}
    </ListSection>
  )
}
