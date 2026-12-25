import type { SyncClient } from "@timecalendar/client-core/sync"
import { Stack } from "expo-router"
import { useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { haptics } from "@/design"
import { createSignOut, useFlowState } from "@/features/account/data/leaving"

import { SignOutSteps } from "./sign-out-steps"
import { useCloseSheet, useCloseWhenOver } from "./use-close-sheet"
import { useSheetExits } from "./use-sheet-exits"

/** The sheet `/account/sign-out`. */
export function SignOutContent({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const [signOut] = useState(() => createSignOut(client))
  const state = useFlowState(signOut)
  const account = useSyncExternalStore(client.subscribe, client.getState)
  const isStill = useSyncExternalStore(client.subscribe, signOut.isStill)
  const close = useCloseSheet()
  const cancel = useSheetExits({ ...signOut, close })

  // Opened by a link. Afterwards, the account was deleted elsewhere or somebody signed in.
  const isSignedIn =
    "setAside" in account &&
    account.status !== "signedOut" &&
    account.status !== "accountDeleted"
  const isOver =
    state.step === "done" ||
    state.step === "over" ||
    (state.step !== "leaving" && !isStill) ||
    (state.step === "choose" && !isSignedIn)
  useCloseWhenOver(isOver, () => {
    if (state.step === "done") {
      haptics.success()
      AccessibilityInfo.announceForAccessibility(t("account.leaving.signedOut"))
    }
    close()
  })

  const isTooLate =
    state.step === "leaving" || state.step === "done" || state.step === "over"
  return (
    <>
      <Stack.Screen options={{ title: t("account.leaving.signOut") }} />
      <SheetHeader
        testID="sign-out"
        cancel={{
          label: t("common.cancel"),
          onPress: cancel,
          disabled: isTooLate,
        }}
        dismissDisabled={isTooLate}
      />
      <SignOutSteps
        state={state}
        setAside={"setAside" in account ? account.setAside : null}
        actions={{ ...signOut, close: cancel }}
      />
    </>
  )
}
