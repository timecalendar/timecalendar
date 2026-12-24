import type { NetworkAnswer, SyncNetwork } from "@timecalendar/client-core/sync"
import { emptyTab } from "./accountSession"
import { withLock } from "./withLock"

// One page of the browser sends at a time. The others read what it writes in
// the database, and take over when it closes, or sleeps for too long.

const LOCK = "tc-web-sync"
const PATIENCE_MS = 45_000

export type Sender = {
  /** The calls to give to the engine. */
  network: SyncNetwork
  /** Runs a `syncNow` of the engine once no other page sends. */
  run: <R>(work: () => Promise<R>) => Promise<R>
}

/**
 * Wraps the calls of this page. The page empties itself when the server says
 * that the session belongs to somebody else. A page that slept while another
 * one took its place sends nothing more in that run: its engine reads what the
 * other one wrote, and decides again.
 */
export function createSender(network: SyncNetwork): Sender {
  let isSending = () => true
  const guard =
    <Request extends readonly unknown[], Answer>(
      call: (...request: Request) => Promise<NetworkAnswer<Answer>>,
    ) =>
    async (...request: Request): Promise<NetworkAnswer<Answer>> => {
      if (!isSending()) return { status: "none", isOffline: false }
      const answer = await call(...request)
      if (answer.status === "error" && answer.code === "OTHER_ACCOUNT")
        await emptyTab("otherAccount")
      return answer
    }
  return {
    network: {
      sync: guard(network.sync),
      readAccount: guard(network.readAccount),
      startAccount: guard(network.startAccount),
      matchCalendars: guard(network.matchCalendars),
    },
    run: (work) =>
      withLock(LOCK, PATIENCE_MS, async (isMine) => {
        isSending = isMine
        try {
          return await work()
        } finally {
          isSending = () => true
        }
      }),
  }
}
