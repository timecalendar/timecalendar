import type { SyncClient } from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import { getJoining, useJoiningState } from "@/features/account/data/joining"
import { DEVICE_KIND } from "@/features/account/ui/shared/device"

import { JoiningDifferences } from "./differences"

const close = () => {
  if (router.canDismiss()) router.dismiss()
  else router.replace("/")
}

/**
 * The page behind [Compare]. The list lives as long as the sheet behind it: a
 * link that opens the page alone has nothing to show, and leaves.
 */
export function DifferencesContent({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const state = useJoiningState(getJoining(client))
  const isHere = state.step === "done"
  useEffect(() => {
    if (!isHere) close()
  }, [isHere])
  return (
    <>
      <Stack.Screen options={{ title: t("account.joining.compare") }} />
      <SheetHeader
        cancel={{ label: t("account.joining.close"), onPress: close }}
        testID="joining-differences"
      />
      {isHere ? (
        <JoiningDifferences
          differences={state.result.differences}
          device={DEVICE_KIND}
        />
      ) : null}
    </>
  )
}
