import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import {
  getJoining,
  isNotAvailableYet,
  type Joining,
  type JoiningState,
} from "@/features/account/data/joining"
import { hasJoined } from "@/features/account/data/session/identity"
import { DEVICE_KIND } from "@/features/account/ui/shared/device"
import { useSyncCalendars } from "@/features/calendar/data"
import { getJoinedClasses } from "@/features/sync/data/arrivals"

import { JoiningEnd } from "./end"
import { JoiningFailed } from "./failure"
import { JoiningNotYet } from "./not-yet"
import { JoiningQuestion } from "./question"
import { useJoiningSheet } from "./use-joining-sheet"

type DoneState = Extract<JoiningState, { step: "done" }>

/** The sheet that opens after a sign-in: it begins the joining, asks, and tells the end. */
export function JoiningContent({
  client,
  identity,
  endsFirstLaunch = false,
}: {
  client: SyncClient
  identity: SignInIdentity | null
  /** Opened from the school picker: the end leaves for Home. */
  endsFirstLaunch?: boolean
}) {
  const { t } = useTranslation()
  const joining = getJoining(client)
  const sheet = useJoiningSheet({ joining, identity, endsFirstLaunch })

  return (
    <>
      <Stack.Screen options={{ title: t("account.joining.header") }} />
      <SheetHeader
        cancel={
          sheet.isCancellable
            ? { label: t("common.cancel"), onPress: sheet.cancel }
            : {
                label: t("account.joining.close"),
                onPress: sheet.closeFromHeader,
              }
        }
        testID="joining"
      />
      <JoiningPage joining={joining} sheet={sheet} />
    </>
  )
}

function JoiningPage({
  joining,
  sheet: { state, cancel, close, finish },
}: {
  joining: Joining
  sheet: ReturnType<typeof useJoiningSheet>
}) {
  if (state.step === "ask")
    return isNotAvailableYet(state.sheet) ? (
      <JoiningNotYet device={DEVICE_KIND} onClose={cancel} />
    ) : (
      <JoiningQuestion
        sheet={state.sheet}
        identity={state.identity}
        device={DEVICE_KIND}
        isSignedIn={hasJoined(state.identity)}
        onAnswer={joining.answer}
        onCancel={cancel}
      />
    )
  if (state.step === "failed")
    return (
      <JoiningFailed
        reason={state.reason}
        device={DEVICE_KIND}
        onRetry={joining.retry}
        onClose={close}
      />
    )
  if (state.step === "done" && !state.isSilent)
    return (
      <LoadedEnd
        state={state}
        onDone={finish}
        onSetUpNotifications={() => {
          finish()
          router.push("/notification-settings")
        }}
      />
    )
  return <JoiningWait />
}

export function JoiningWait() {
  const { t } = useTranslation()
  return (
    <RootPage surface="grouped" lane="readable">
      <StatusView
        kind="loading"
        presentation="screen"
        title={t("account.joining.onItsWay")}
        testID="joining-wait"
      />
    </RootPage>
  )
}

/** The account gives the calendars, the school their classes. */
function LoadedEnd({
  state,
  onDone,
  onSetUpNotifications,
}: {
  state: DoneState
  onDone: () => void
  onSetUpNotifications: () => void
}) {
  const { sync } = useSyncCalendars()
  const [classes, setClasses] = useState<"loading" | "ready" | "missing">(
    "loading",
  )
  const isStarted = useRef(false)
  useEffect(() => {
    if (isStarted.current) return
    isStarted.current = true
    // Already asked by the joining itself, which goes on when this page closes.
    const asked = getJoinedClasses() ?? sync({ freshAfterCurrent: true })
    void asked.then((outcome) =>
      setClasses(outcome?.status === "failed" ? "missing" : "ready"),
    )
  }, [sync])
  return (
    <JoiningEnd
      result={state.result}
      classes={classes}
      onCompare={() => router.push("/account/differences")}
      onSetUpNotifications={onSetUpNotifications}
      onDone={onDone}
    />
  )
}
