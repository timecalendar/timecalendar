import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { Stack } from "expo-router"
import { useEffect, useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import {
  type AccountServer,
  createDeletion,
  useFlowState,
} from "@/features/account/data/leaving"

import { DeleteSteps } from "./delete-steps"
import { useCloseSheet, useCloseWhenOver } from "./use-close-sheet"
import { useConfirmRemoval } from "./use-confirm-removal"
import { useSheetExits } from "./use-sheet-exits"

/** The sheet `/account/delete`. It needs no sync: it works when sync is paused. */
export function DeleteContent({
  client,
  server,
  identity,
}: {
  client: SyncClient
  server: AccountServer
  identity: SignInIdentity | null
}) {
  const { t } = useTranslation()
  const [deletion] = useState(() =>
    createDeletion({ client, server, method: identity?.method ?? null }),
  )
  const state = useFlowState(deletion)
  const close = useCloseSheet()
  const cancel = useSheetExits({ ...deletion, close })
  const removeData = useConfirmRemoval(client)

  useEffect(() => deletion.leave, [deletion])

  // Opened by a link, with nobody signed in.
  const [hasNobody] = useState(identity === null)
  const isOver =
    useSyncExternalStore(client.subscribe, deletion.isOver) || hasNobody
  useCloseWhenOver(isOver, close)
  if (hasNobody) return null

  const isDone = state.step === "done"
  const isTooLate = state.step === "deleting"
  return (
    <>
      <Stack.Screen options={{ title: t("account.leaving.delete") }} />
      <SheetHeader
        testID="delete"
        cancel={{
          label: t(isDone ? "account.leaving.close" : "common.cancel"),
          onPress: cancel,
          disabled: isTooLate,
        }}
        dismissDisabled={isTooLate}
      />
      <DeleteSteps
        state={state}
        actions={{ ...deletion, close: cancel, removeData }}
      />
    </>
  )
}
