import type { SyncClient } from "@timecalendar/client-core/sync"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, Alert, StyleSheet } from "react-native"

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
import { Spacing } from "@/theme"

import { useConfirmRemoval } from "./use-confirm-removal"

// The blocks of the account screen that let a student leave.

export function DeleteAccountRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <ListSection style={styles.apart}>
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

/** Here, or everywhere else after losing a phone: this one then stays signed in. */
export function SignOutRows({
  server,
  onSignOut,
  initialResult = "idle",
}: {
  server: AccountServer
  onSignOut: () => void
  initialResult?: OthersResult
}) {
  const { t } = useTranslation()
  const device = useDeviceName()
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
          label={t("account.leaving.signOutHere", { device })}
          leading={{
            icon: {
              ios: "rectangle.portrait.and.arrow.right",
              android: "logout",
              tone: "gray",
            },
          }}
          onPress={onSignOut}
          testID="account-sign-out"
        />
        <ListRow
          label={t("account.leaving.others")}
          leading={{
            icon: {
              ios: "laptopcomputer.and.iphone",
              android: "devices",
              tone: "gray",
            },
          }}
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

// Not next to what a student taps every day.
const styles = StyleSheet.create({ apart: { marginTop: Spacing.three } })
