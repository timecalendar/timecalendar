import {
  endPhoneSession,
  setPhoneSession,
} from "@/features/account/data/leaving/phone-session"
import { registerSessionResetParticipant } from "@/features/environment/data"

import { createPhoneSession } from "./phone-session"
import { createSignIn } from "./sign-in"

export type { SignInMethod } from "./attempt"
export type { PhoneSession, SessionState } from "./phone-session"
export type { SignInResult, SignInStatus } from "./sign-in"

/** The session of this phone. One for the whole app. */
export const phoneSession = createPhoneSession()
export const signIn = createSignIn(phoneSession)

// Leaving ends it from now on: a sign-out that was cut is finished before the first screen.
setPhoneSession(phoneSession)

// The app is changing server: this session belongs to the one it leaves.
registerSessionResetParticipant(endPhoneSession)
