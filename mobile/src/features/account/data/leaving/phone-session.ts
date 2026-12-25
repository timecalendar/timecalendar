import { endSessions } from "./session-endings"

/**
 * The session of this phone, as leaving sees it. It is given to `setPhoneSession` when
 * its module loads: a sign-out that was cut is ended before the first screen.
 */
export interface PhoneSession {
  /**
   * Erases the tokens here, in secure storage and in memory, and keeps the session for
   * `endSessions`. A refresh under way saves nothing after it, and a sign-in made after
   * it is not touched.
   */
  forget: () => Promise<void>
  /** Another value after each sign-in, null with nobody. The end of a session keeps it. */
  getSignIn: () => string | null
  /** Whether a sign-in is being kept: who is here changes when it ends. */
  isSaving: () => boolean
  whenSaved: () => Promise<void>
}

const NOBODY: PhoneSession = {
  forget: () => Promise.resolve(),
  getSignIn: () => null,
  isSaving: () => false,
  whenSaved: () => Promise.resolve(),
}

let session = NOBODY

export function setPhoneSession(value: PhoneSession): void {
  session = value
}

/** For the test that wants an ending for every token kept on the phone. */
export const hasPhoneSession = (): boolean => session !== NOBODY

export const getSignIn = (): string | null => session.getSignIn()

/** Whether somebody signed in after `signIn`. */
export function isOtherSignIn(signIn: string | null): boolean {
  const now = getSignIn()
  return now !== null && now !== signIn
}

export async function whenNobodySignsIn(): Promise<void> {
  if (!session.isSaving()) return
  await session.whenSaved()
  // The next one can have begun.
  await whenNobodySignsIn()
}

/**
 * Signs this phone out, offline too. The token waits in a place of its own, where no
 * sync reads it, until the login server has ended the session.
 */
export async function endPhoneSession(): Promise<void> {
  await session.forget()
  void endSessions()
}
