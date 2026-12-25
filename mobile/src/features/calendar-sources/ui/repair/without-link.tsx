import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"

import { useRecoveryTexts } from "./use-recovery-texts"

/**
 * What is left when the link will not work: the classes by hand while the
 * school may still answer, a message to the school when only it can help.
 */
export function WithoutLink({
  disabled,
  onAddByHand,
  onSendMessage,
}: {
  disabled: boolean
  onAddByHand?: () => void
  onSendMessage?: () => void
}) {
  const { noLink } = useRecoveryTexts()
  const { t } = useTranslation()
  return (
    <ListSection testID="repair-link-without">
      {onAddByHand ? (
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
      ) : null}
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
