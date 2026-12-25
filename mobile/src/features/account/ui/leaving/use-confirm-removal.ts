import type { SyncClient } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { Alert } from "react-native"

import { eraseEverything, openQuestion } from "@/features/account/data/leaving"
import { useFormatDay } from "@/features/account/ui/shared/day"
import { useDeviceName } from "@/features/account/ui/shared/device"

/** After a deletion the data is nowhere else: the student confirms once more. */
export function useConfirmRemoval(client: SyncClient): () => void {
  const { t } = useTranslation()
  const formatDay = useFormatDay()
  const device = useDeviceName()
  return () => {
    const question = openQuestion(client)
    const state = client.getState()
    const copy = "setAside" in state ? state.setAside : null
    Alert.alert(
      t("account.leaving.afterDeletion.title", { device }),
      [
        t("account.leaving.afterDeletion.body"),
        ...(copy
          ? [
              t("account.leaving.erasesCopy", {
                date: formatDay(copy.savedAt),
              }),
            ]
          : []),
      ].join(" "),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("account.leaving.afterDeletion.confirm"),
          style: "destructive",
          onPress: () => void question.ifStill(eraseEverything),
        },
      ],
    )
  }
}
