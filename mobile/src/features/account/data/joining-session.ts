import { recordUnknownError } from "@/firebase"

import type { Joining, JoiningState } from "./joining"
import { endPhoneSession } from "./leaving/phone-session"
import type { PhoneSession } from "./session"

/** Left from here, the student has joined no account. */
const NOT_JOINED: readonly JoiningState["step"][] = ["reading", "ask", "failed"]

type Session = Pick<PhoneSession, "showEndedAgain">

async function undoSignIn(session: Session): Promise<void> {
  await endPhoneSession()
  session.showEndedAgain()
}

/**
 * [Cancel] and a closed failure end the session: "you stay signed out". A failure on the
 * screen keeps it, because [Try again] uses it. Returns how to stop.
 */
export function endSessionWithoutAccount(
  joining: Pick<Joining, "getState" | "subscribe">,
  session: Session,
): () => void {
  let { step } = joining.getState()
  return joining.subscribe(() => {
    const before = step
    step = joining.getState().step
    if (step !== "idle" || !NOT_JOINED.includes(before)) return
    undoSignIn(session).catch((error: unknown) => {
      recordUnknownError(error, "account/sign-in-undo")
    })
  })
}
