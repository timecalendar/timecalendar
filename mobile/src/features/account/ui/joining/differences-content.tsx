import type {
  FieldDifference,
  SyncClient,
} from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import {
  getJoining,
  type JoiningState,
  useJoiningState,
} from "@/features/account/data/joining"
import { DEVICE_KIND } from "@/features/account/ui/shared/device"
import { useReplacedDates } from "@/features/personal-events/data"

import { JoiningDifferences } from "./differences"
import { getNotKeptText } from "./differences-text"

const close = () => {
  if (router.canDismiss()) router.dismiss()
  else router.replace("/")
}

/** None when there is nothing to compare. */
function getDifferences(state: JoiningState): readonly FieldDifference[] {
  if (state.step === "done") return state.result.differences
  return state.step === "ask" ? state.sheet.notKept : []
}

/**
 * The page behind [Compare], after the joining or before the answer, which is then still
 * to be given in the sheet behind it. The list lives as long as the sheet behind it, or as the
 * row of the account screen: a link that opens the page alone has nothing to show, and
 * leaves.
 */
export function DifferencesContent({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const joining = getJoining(client)
  const state = useJoiningState(joining)
  const differences = getDifferences(state)
  const replacedDates = useReplacedDates()
  const isHere = state.step === "done" || differences.length > 0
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
          intro={
            state.step === "done"
              ? t("account.joining.compareIntro")
              : getNotKeptText(differences, t)
          }
          differences={differences}
          replacedDates={replacedDates}
          device={DEVICE_KIND}
        />
      ) : null}
    </>
  )
}
