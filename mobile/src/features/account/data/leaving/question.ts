import type { SyncClient, SyncState } from "@timecalendar/client-core/sync"

import { getSignIn, isOtherSignIn, whenNobodySignsIn } from "./phone-session"

/**
 * What was on the screen when the student was asked. A choice that erases, replaces or
 * signs out belongs to it: somebody else can sign in while a question is open, and an
 * alert of the system cannot always be closed.
 */
export type Question = {
  /** The same student, or still nobody, and the same copy set aside. */
  readonly isStill: () => boolean
  /** Another sign-in is here now. Not the end of the one that was there. */
  readonly hasNewcomer: () => boolean
  /**
   * Does what was asked, once a sign-in that is being kept has ended. Null, and nothing
   * done, when the question is about something else than what is here now. Also null when
   * the answer comes late, to somebody else.
   */
  readonly ifStill: <T>(act: () => Promise<T>) => Promise<T | null>
  /** The same, with an answer that comes late: what it changed has to be followed. */
  readonly ifStillWithLateAnswer: Question["ifStill"]
}

/** Undefined during a joining: nothing can be said about a copy then. */
const getCopy = (state: SyncState): string | null | undefined =>
  "setAside" in state ? (state.setAside?.savedAt ?? null) : undefined

/** `client`: only for a choice about the data, which can lose the copy set aside. */
export function openQuestion(client?: Pick<SyncClient, "getState">): Question {
  const readCopy = () => client && getCopy(client.getState())
  const signIn = getSignIn()
  const copy = readCopy()
  const isStill = () => getSignIn() === signIn && readCopy() === copy
  const hasNewcomer = () => isOtherSignIn(signIn)

  const ifStillWithLateAnswer: Question["ifStill"] = async (act) => {
    await whenNobodySignsIn()
    // Nothing waits between this and the work: no sign-in can come in between.
    if (!isStill()) return null
    try {
      return await act()
    } catch (error) {
      // Refused by the storage: a sign-in was kept before the write.
      if (hasNewcomer()) return null
      throw error
    }
  }

  return {
    isStill,
    hasNewcomer,
    ifStill: async (act) => {
      const answer = await ifStillWithLateAnswer(act)
      return hasNewcomer() ? null : answer
    },
    ifStillWithLateAnswer,
  }
}
