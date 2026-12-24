import { useTranslation } from "react-i18next"
import { Alert } from "react-native"

import { eraseEverything } from "@/features/account/data/leaving"
import { useDeviceName } from "@/features/account/ui/shared/device"

/** After a deletion the data is nowhere else: the student confirms once more. */
export function useConfirmRemoval(): () => void {
  const { t } = useTranslation()
  const device = useDeviceName()
  return () =>
    Alert.alert(
      t("account.leaving.afterDeletion.title", { device }),
      t("account.leaving.afterDeletion.body"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("account.leaving.afterDeletion.confirm"),
          style: "destructive",
          onPress: () => void eraseEverything(),
        },
      ],
    )
}
