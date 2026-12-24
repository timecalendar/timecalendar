import type { SignedInState } from "@timecalendar/client-core/sync"
import { router } from "expo-router"
import { type ReactNode, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  ErrorNotice,
  ListCell,
  ListRow,
  ListSection,
  ThemedText,
} from "@/design"
import { useAccount } from "@/features/account/data"
import { isTooLong } from "@/features/account/data/refused"
import { useRefused } from "@/features/account/data/use-client-list"
import { SignInButtons } from "@/features/account/ui/session/sign-in-buttons"
import {
  isProblem,
  PROBLEMS,
} from "@/features/account/ui/session/sign-in-problem"
import { useFormatDay } from "@/features/account/ui/shared/day"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { Spacing } from "@/theme"

type In<S extends SignedInState["status"]> = Extract<
  SignedInState,
  { status: S }
>

export type StoppedState = In<
  | "sessionEnded"
  | "updateRequired"
  | "notStarted"
  | "offline"
  | "paused"
  | "itemsRefused"
>

/** Why sync stopped, whether the edits are safe, and what there is to do. */
export function SyncStoppedNotice({
  state,
  device: kind,
}: {
  state: StoppedState
  device?: DeviceKind | undefined
}) {
  const { t } = useTranslation()
  const device = useDeviceName(kind)
  switch (state.status) {
    case "sessionEnded":
      return <SessionEnded state={state} device={device} />
    case "notStarted":
      return <NotStarted state={state} device={device} />
    case "itemsRefused":
      return <ItemsRefused />
    case "offline":
      return <Notice>{t("account.trouble.offline")}</Notice>
    case "updateRequired":
    case "paused":
      return <Notice>{t(`account.trouble.${state.status}`, { device })}</Notice>
  }
}

function Notice({
  since,
  children,
  problem,
  action,
}: {
  since?: string
  children: string
  problem?: string | undefined
  action?: ReactNode
}) {
  const { t } = useTranslation()
  const formatDay = useFormatDay()
  return (
    <ListSection>
      <ListCell testID="account-sync-stopped">
        <View style={styles.notice}>
          {since ? (
            <ThemedText type="headline" accessibilityRole="header">
              {t("account.trouble.pausedSince", { date: formatDay(since) })}
            </ThemedText>
          ) : null}
          <ThemedText>{children}</ThemedText>
          {problem ? (
            <ErrorNotice
              compact
              message={problem}
              testID="account-sign-in-again-problem"
            />
          ) : null}
          {action}
        </View>
      </ListCell>
    </ListSection>
  )
}

function SessionEnded({
  state,
  device,
}: {
  state: In<"sessionEnded">
  device: string
}) {
  const { t } = useTranslation()
  const { identity, signIn, signInStatus, clearSignInResult } = useAccount()
  const { method: running, result } = signInStatus

  // Said once: not again when the student comes back to the screen.
  useEffect(() => clearSignInResult, [clearSignInResult])

  const getProblem = () => {
    // The last button says its own problems.
    if (!identity || !isProblem(result)) return undefined
    // "Continue without an account" is no way out here.
    return result === "failed"
      ? t("account.trouble.signInFailed", { device })
      : t(PROBLEMS[result])
  }

  return (
    <Notice
      since={state.since}
      problem={getProblem()}
      action={
        identity ? (
          <Button
            variant="filled"
            label={t("account.trouble.signInAgain")}
            busy={running !== null}
            onPress={() => void signIn(identity.method)}
            testID="account-sign-in-again"
          />
        ) : (
          <SignInButtons />
        )
      }
    >
      {t("account.trouble.sessionEnded", { device })}
    </Notice>
  )
}

/**
 * A restore erased the account this phone was using. Another device may have
 * started it again since, so it is not always empty. The sheet of T28 asks.
 */
function NotStarted({
  state,
  device,
}: {
  state: In<"notStarted">
  device: string
}) {
  const { t } = useTranslation()
  return (
    <Notice
      since={state.since}
      action={
        <Button
          variant="filled"
          label={t("account.trouble.resume")}
          onPress={() => router.push("/account/joining")}
          testID="account-resume"
        />
      }
    >
      {t("account.trouble.notStarted", { device })}
    </Notice>
  )
}

function ItemsRefused() {
  const { t } = useTranslation()
  const items = useRefused()
  if (!items || items.length === 0) return null
  const reason = items.every(isTooLong) ? "tooLong" : "refused"
  return (
    <ListSection>
      <ListRow
        label={t(`account.trouble.${reason}`, { count: items.length })}
        testID="account-refused"
      />
      <ListRow
        label={t("account.leaving.view")}
        href="/account/refused"
        trailing="chevron"
        testID="account-refused-view"
      />
    </ListSection>
  )
}

const styles = StyleSheet.create({ notice: { gap: Spacing.three } })
