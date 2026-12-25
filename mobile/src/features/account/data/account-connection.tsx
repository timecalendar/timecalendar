import { router } from "expo-router"
import {
  type PropsWithChildren,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"

import { recordUnknownError } from "@/firebase"

import { createAccountClient } from "./account-client"
import { AccountProvider } from "./account-context"
import { useConfigurationRefresh } from "./configuration"
import { isFirstLaunch } from "./first-launch"
import { getJoining } from "./joining"
import { endSessionWithoutAccount, resumeJoining } from "./joining-session"
import { AccountServerProvider } from "./leaving/account-server"
import { createServerCalls } from "./leaving/server-calls"
import { phoneSession, signIn } from "./session"
import { explainEnding } from "./session/ending"

const SERVER = {
  ...createServerCalls(phoneSession),
  confirmWithApple: signIn.confirmWithApple,
}

/**
 * Connects the session of this phone to the screens. Starting it reads the phone, and
 * asks our server what this app may offer: the login server hears from a phone only after
 * a tap on a sign-in button, then when a signed-in phone needs an access token.
 */
export function AccountConnection({ children }: PropsWithChildren) {
  useConfigurationRefresh()
  const session = useSyncExternalStore(
    phoneSession.subscribe,
    phoneSession.getState,
    phoneSession.getState,
  )
  const signInStatus = useSyncExternalStore(
    signIn.subscribe,
    signIn.getStatus,
    signIn.getStatus,
  )
  const [{ account, joining }] = useState(() => {
    const created = createAccountClient(phoneSession)
    return {
      account: created,
      joining: getJoining(
        created.client,
        created.isResuming,
        phoneSession.isSaving,
      ),
    }
  })
  const { client } = account

  useEffect(() => {
    const stopEnding = endSessionWithoutAccount(joining, phoneSession, client)
    let stopResuming = () => {}
    let isStopped = false
    void account
      .start()
      .catch((error: unknown) => recordUnknownError(error, "account/start"))
      .then(() => {
        if (!isStopped)
          stopResuming = resumeJoining(joining, phoneSession, account)
      })
    return () => {
      isStopped = true
      stopEnding()
      stopResuming()
    }
  }, [account, client, joining])

  const { status } = session
  useEffect(
    () => (status === "ended" ? explainEnding(client) : undefined),
    [client, status],
  )

  // Here and not in the screen: the return may open the app again, or come after the
  // student has left the screen. Joining decides whether there is a question.
  const isJustSignedIn = signInStatus.result === "signedIn"
  useEffect(() => {
    if (!isJustSignedIn) return
    signIn.clearResult()
    router.push(
      isFirstLaunch()
        ? { pathname: "/account/joining", params: { firstLaunch: "1" } }
        : "/account/joining",
    )
  }, [isJustSignedIn])

  const value = {
    client,
    identity: session.status === "signedOut" ? null : session.identity,
    signIn: signIn.signIn,
    signInStatus,
    clearSignInResult: signIn.clearResult,
  }
  return (
    <AccountProvider value={value}>
      <AccountServerProvider value={SERVER}>{children}</AccountServerProvider>
    </AccountProvider>
  )
}
