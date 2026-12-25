import type { SyncClient } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, Alert } from "react-native"

import { ErrorNotice, ListRow, ListSection, pageBlockStyle } from "@/design"
import {
  type AccountServer,
  openQuestion,
  type Question,
  toProblem,
} from "@/features/account/data/leaving"
import { closeDeleted } from "@/features/account/ui/shared/close-deleted"
import { useDeviceName } from "@/features/account/ui/shared/device"
import { recordUnknownError } from "@/firebase"

import { useConfirmRemoval } from "./use-confirm-removal"

// The blocks of the account screen that let a student leave.

export function SignOutRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <ListSection>
      <ListRow
        label={t("account.leaving.signOut")}
        onPress={onPress}
        testID="account-sign-out"
      />
    </ListSection>
  )
}

export function DeleteAccountRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <ListSection>
      <ListRow
        destructive
        label={t("account.leaving.delete")}
        onPress={onPress}
        testID="account-delete"
      />
    </ListSection>
  )
}

type OthersResult = "idle" | "running" | "done" | "failed" | "signInFirst"

/** After losing a phone. This one stays signed in. */
export function OtherDevicesRow({
  server,
  initialResult = "idle",
}: {
  server: AccountServer
  initialResult?: OthersResult
}) {
  const { t } = useTranslation()
  const [result, setResult] = useState(initialResult)

  const signOutOthers = async (question: Question) => {
    setResult("running")
    let next: OthersResult
    try {
      const answer = await question.ifStill(server.signOutOthers)
      // Also when the student has signed out here meanwhile.
      if (answer === null || !question.isStill()) next = "idle"
      else if (answer.status === "ok") next = "done"
      else next = toProblem(answer) === "signInFirst" ? "signInFirst" : "failed"
    } catch (error) {
      recordUnknownError(error, "account/sign-out-others")
      next = "failed"
    }
    setResult(next)
    if (next === "done")
      AccessibilityInfo.announceForAccessibility(
        t("account.leaving.others.done"),
      )
  }

  const confirm = () => {
    const question = openQuestion()
    Alert.alert(
      t("account.leaving.others.title"),
      t("account.leaving.others.body"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("account.leaving.signOut"),
          style: "destructive",
          onPress: () => void signOutOthers(question),
        },
      ],
    )
  }

  const hasFailed = result === "failed" || result === "signInFirst"
  return (
    <>
      {hasFailed ? (
        <ErrorNotice
          compact
          message={t(`account.leaving.others.${result}`)}
          style={pageBlockStyle}
          testID="account-sign-out-others-problem"
        />
      ) : null}
      <ListSection
        footer={
          result === "done" ? t("account.leaving.others.done") : undefined
        }
      >
        <ListRow
          label={t("account.leaving.others")}
          onPress={confirm}
          disabled={result === "running"}
          testID="account-sign-out-others"
        />
      </ListSection>
    </>
  )
}

/** The account was deleted, here or on another device. */
export function AccountDeletedNotice({ client }: { client: SyncClient }) {
  const { t } = useTranslation()
  const device = useDeviceName()
  const removeData = useConfirmRemoval(client)
  return (
    <ListSection>
      <ListRow
        label={t("account.leaving.deletedElsewhere")}
        testID="account-deleted"
      />
      <ListRow
        destructive
        label={t("account.leaving.remove", { device })}
        onPress={removeData}
        testID="account-deleted-remove-data"
      />
      <ListRow
        label={t("account.leaving.close")}
        onPress={() => closeDeleted(client)}
        testID="account-deleted-close"
      />
    </ListSection>
  )
}
