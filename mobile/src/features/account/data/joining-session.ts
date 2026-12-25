import type { SyncClient } from "@timecalendar/client-core/sync"
import { AppState } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { recordUnknownError } from "@/firebase"

import type { AccountClient } from "./account-client"
import type { Joining, JoiningState } from "./joining"
import { leaveData } from "./leaving/leaving"
import { endSessions } from "./leaving/session-endings"
import type { PhoneSession } from "./session"
import { hasJoined } from "./session/identity"

/** Left from here, the student has joined no account. */
const NOT_JOINED: readonly JoiningState["step"][] = ["reading", "ask", "failed"]

type Session = Pick<PhoneSession, "getState" | "undoSignIn">

/** The student who has signed in and has not joined an account yet. */
export function getUnjoined(session: Pick<PhoneSession, "getState">) {
  const state = session.getState()
  return state.status === "signedIn" && !hasJoined(state.identity)
    ? state.identity
    : null
}

async function leaveFrom(
  step: JoiningState["step"],
  session: Session,
  client: Pick<SyncClient, "signOut">,
): Promise<void> {
  if (getUnjoined(session)) {
    await session.undoSignIn()
    await endSessions()
  }
  // An account to start again: the student was signed in before the question, and it
  // says that [Cancel] signs out. A failure only waits.
  else if (step === "ask" && session.getState().status === "signedIn")
    await leaveData(() => client.signOut("keep"))
}

/**
 * [Cancel] and a closed failure end the session: "you stay signed out". A failure on the
 * screen keeps it, because [Try again] uses it. Returns how to stop.
 */
export function endSessionWithoutAccount(
  joining: Pick<Joining, "getState" | "subscribe">,
  session: Session,
  client: Pick<SyncClient, "signOut">,
): () => void {
  let { step } = joining.getState()
  return joining.subscribe(() => {
    const before = step
    step = joining.getState().step
    if (step !== "idle" || !NOT_JOINED.includes(before)) return
    leaveFrom(before, session, client).catch((error: unknown) => {
      recordUnknownError(error, "account/sign-in-undo")
    })
  })
}

/**
 * A joining that did not end goes on when the app starts, when the student returns and
 * when the network is back. Returns how to stop.
 */
export function resumeJoining(
  joining: Pick<Joining, "resume">,
  session: Pick<PhoneSession, "getState">,
  { getRetryAt }: Pick<AccountClient, "getRetryAt">,
): () => void {
  const resume = () => {
    const identity = getUnjoined(session)
    if (identity && Date.now() >= getRetryAt()) joining.resume(identity)
  }
  resume()
  const stopOnline = onOnlineRegained(resume)
  const appState = AppState.addEventListener("change", (next) => {
    if (next === "active") resume()
  })
  return () => {
    stopOnline()
    appState.remove()
  }
}
