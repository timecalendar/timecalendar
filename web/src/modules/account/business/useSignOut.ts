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
      async ({ own, rest }): Promise<LossAnswer<SignOutLoss>> => {
        const now = await session.endRest(rest)
        if (now) return { step: "ask", loss: sum(own, now) }
        const answer: SignOutStep = await leave(own.revision)
        if (answer.step === "done") return answer
        return {
          step: "ask",
          loss: sum(answer.list, await session.readRest()),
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
