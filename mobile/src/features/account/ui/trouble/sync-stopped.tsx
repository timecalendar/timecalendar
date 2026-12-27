import type { SignedInState } from "@timecalendar/client-core/sync"
import { router } from "expo-router"
import { type ReactNode, useEffect } from "react"
import { useTranslation } from "react-i18next"

import { Button, ErrorNotice, type PageHeroProps } from "@/design"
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
import { StatusHero } from "@/features/account/ui/shared/status-hero"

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
    case "updateRequired":
    case "paused":
      return (
        <Notice
          icon={ICONS[state.status]}
          title={t(`account.trouble.${state.status}.title`)}
        >
          {t(`account.trouble.${state.status}`, { device })}
        </Notice>
      )
  }
}

const ICONS = {
  offline: { ios: "wifi.slash", android: "wifi_off" },
  updateRequired: { ios: "arrow.down.app", android: "system_update" },
  paused: {
    ios: "exclamationmark.arrow.triangle.2.circlepath",
    android: "sync_problem",
  },
  refused: { ios: "exclamationmark.icloud", android: "error_outline" },
  stopped: { ios: "pause", android: "sync_problem" },
} as const satisfies Record<string, PageHeroProps["icon"]>

function usePausedSince(since: string): string {
  const { t } = useTranslation()
  return t("account.trouble.pausedSince", { date: useFormatDay()(since) })
}

function Notice({
  icon,
  title,
  children,
  problem,
  action,
}: {
  icon: PageHeroProps["icon"]
  title: string
  children: string
  problem?: string | undefined
  action?: ReactNode
}) {
  return (
    <StatusHero
      icon={icon}
      tone="warning"
      title={title}
      caption={children}
      testID="account-sync-stopped"
    >
      {problem ? (
        <ErrorNotice
          compact
          message={problem}
          testID="account-sign-in-again-problem"
        />
      ) : null}
      {action}
    </StatusHero>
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
  const title = usePausedSince(state.since)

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
      icon={ICONS.stopped}
      title={title}
      problem={getProblem()}
      action={
        identity ? (
          <Button
            variant="filled"
            size="large"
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
  const title = usePausedSince(state.since)
  return (
    <Notice
      icon={ICONS.stopped}
      title={title}
      action={
        <Button
          variant="filled"
          size="large"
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
    <StatusHero
      icon={ICONS.refused}
      tone="warning"
      title={t(`account.trouble.${reason}`, { count: items.length })}
      caption={t("account.trouble.restSynced")}
      testID="account-sync-stopped"
    >
      <Button
        variant="filled"
        size="large"
        label={t("account.leaving.view")}
        onPress={() => router.push("/account/refused")}
        testID="account-refused"
      />
    </StatusHero>
  )
}
