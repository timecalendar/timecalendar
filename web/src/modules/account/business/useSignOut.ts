import type {
  SignOutList,
  SignOutStep,
  SyncClient,
} from "@timecalendar/client-core/sync"
import type { Rest } from "@/modules/sync/session/accountSession"
import { useAccount } from "../data/accountContext"
import { type Loss, type LossAnswer, useLosing } from "./useLosing"

type SignOutLoss = Loss & { rest: Rest }

const sum = (own: SignOutList, rest: Rest): SignOutLoss => ({
  count: own.count + rest.unsent + rest.aside,
  own,
  rest,
})

/** Null when another write came between the two reads: nobody knows then. */
const losingOf = ({ own, rest }: SignOutLoss) =>
  rest.own?.revision === own.revision ? rest.own.losing : null

/** Whether a question already told of these edits, and of no other. */
const isSame = (shown: SignOutLoss, now: SignOutLoss) =>
  losingOf(shown) !== null && losingOf(shown) === losingOf(now)

/**
 * Signing out of this browser. It loses what this page did not send, and what is
 * kept next to it: the edits of the same account, other pages, and what was set
 * aside when our server had lost the account.
 */
export function useSignOut() {
  const { client, session } = useAccount()
  const { confirm, ...losing } = useLosing(async () =>
    sum(await client.prepareSignOut(), await session.readRest()),
  )

  const leaveWith = (leave: SyncClient["putBack"]) =>
    confirm(
      async (shown): Promise<LossAnswer<SignOutLoss>> => {
        let { own } = shown
        for (;;) {
          const rest = await session.endRest(shown.rest)
          if (rest) return { step: "ask", loss: sum(own, rest) }
          const answer: SignOutStep = await leave(own.revision)
          if (answer.step === "done") return answer
          const loss = sum(answer.list, await session.readRest())
          if (!isSame(shown, loss)) return { step: "ask", loss }
          // A send failed meanwhile, for one: the student agreed to all of it.
          own = answer.list
        }
      },
      () => session.end(),
    )

  return {
    ...losing,
    signOut: leaveWith((revision) => client.signOut("remove", revision)),
    putBack: leaveWith(client.putBack),
  }
}
