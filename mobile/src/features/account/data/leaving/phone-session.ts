import { recordUnknownError } from "@/firebase"

import {
  endSessions,
  rememberSessionToEnd,
  type SessionToEnd,
} from "./session-endings"

/**
 * The session of this phone, as leaving sees it. T25 writes the real one, with its
 * tokens under `SECURE_KEYS`, and gives it to `setPhoneSession` when its
 * module loads: a sign-out that was cut is ended before the first screen.
 */
export interface PhoneSession {
  /** What the login server needs to end it, null when nobody is signed in. */
  read: () => Promise<SessionToEnd | null>
  /**
   * Erases the tokens here, in secure storage and in memory. A refresh under way
   * saves nothing after it.
   */
  forget: () => Promise<void>
}

const NOBODY: PhoneSession = {
  read: () => Promise.resolve(null),
  forget: () => Promise.resolve(),
}

let session = NOBODY

export function setPhoneSession(value: PhoneSession): void {
  session = value
}

/** For the test that wants an ending for every token kept on the phone. */
export const hasPhoneSession = (): boolean => session !== NOBODY

/**
 * Signs this phone out, offline too. The token waits in a place of its own, where no
 * sync reads it, until the login server has ended the session.
 */
export async function endPhoneSession(): Promise<void> {
  try {
    const toEnd = await session.read()
    // Kept for later before it is forgotten: a kill between the two ends it twice.
    if (toEnd) await rememberSessionToEnd(toEnd)
  } catch (error) {
    // Secure storage cannot be read. The student leaves all the same.
    recordUnknownError(error, "account/session-to-end")
  }
  await session.forget()
  void endSessions()
}
