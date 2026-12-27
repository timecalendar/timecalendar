import { AppButton, SheetAnswers } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"

export type RepeatPageActionsProps = {
  /** The id of the form that "Appliquer" is for, on the page that has one. */
  applies: string | null
  onCancel: () => void
}

export function RepeatPageActions({
  applies,
  onCancel,
}: RepeatPageActionsProps) {
  const { t } = useTranslation("repeat")
  return (
    <SheetAnswers
      cancel={
        <AppButton variant="text" onClick={onCancel}>
          {t("page.cancel")}
        </AppButton>
      }
    >
      {applies !== null && (
        <AppButton type="submit" form={applies}>
          {t("page.apply")}
        </AppButton>
      )}
    </SheetAnswers>
  )
}
