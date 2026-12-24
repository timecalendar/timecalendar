import type { SyncClient } from "@timecalendar/client-core/sync"
import { Stack } from "expo-router"
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { haptics } from "@/design"
import { createSignOut, useFlowState } from "@/features/account/data/leaving"

import { SignOutSteps } from "./sign-out-steps"
import { useCloseSheet } from "./use-close-sheet"

/** The sheet `/account/sign-out`. */
export function SignOutContent({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const [signOut] = useState(() => createSignOut(client))
  const state = useFlowState(signOut)
  const account = useSyncExternalStore(client.subscribe, client.getState)
  const close = useCloseSheet()

  // Closed by any way before the last answer, the sheet has changed nothing.
  useEffect(() => signOut.leave, [signOut])

  // Opened by a link, or the account was deleted elsewhere meanwhile.
  const isSignedIn =
    "setAside" in account &&
    account.status !== "signedOut" &&
    account.status !== "accountDeleted"
  const isOver =
    state.step === "done" || (state.step === "choose" && !isSignedIn)
  const end = useEffectEvent(() => {
    if (state.step === "done") {
      haptics.success()
      AccessibilityInfo.announceForAccessibility(t("account.leaving.signedOut"))
    }
    close()
  })
  useEffect(() => {
    if (isOver) end()
  }, [isOver])

  const isTooLate = state.step === "leaving" || state.step === "done"
  return (
    <>
      <Stack.Screen options={{ title: t("account.leaving.signOut") }} />
      <SheetHeader
        testID="sign-out"
        cancel={{
          label: t("common.cancel"),
          onPress: close,
          disabled: isTooLate,
        }}
        dismissDisabled={isTooLate}
      />
      <SignOutSteps
        state={state}
        setAside={"setAside" in account ? account.setAside : null}
        actions={{ ...signOut, close }}
      />
    </>
  )
}
