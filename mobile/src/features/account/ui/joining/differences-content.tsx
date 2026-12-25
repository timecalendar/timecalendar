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
 * The page behind [Compare]. The list lives as long as the sheet behind it, or as the
 * row of the account screen: a link that opens the page alone has nothing to show, and
 * leaves.
 */
export function DifferencesContent({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const joining = getJoining(client)
  const state = useJoiningState(joining)
  const isHere = state.step === "done"
  useEffect(() => {
    if (!isHere) close()
  }, [isHere])
  // Opened from the account screen: they are read, and the row there goes.
  useEffect(
    () => () => {
      const last = joining.getState()
      if (last.step === "done" && last.isAfterClose) joining.leave()
    },
    [joining],
  )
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
