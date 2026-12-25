import type {
  ErrorCode,
  NetworkAnswer,
  SyncNetwork,
} from "@timecalendar/client-core/sync"
import { readSignedIn } from "./accountMarker"
import type { OpenAccount } from "./accountSession"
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
 * Wraps the calls made for `account`, which hears every refusal of our server
 * that is about it. An answer that comes once the page is empty is for nobody.
 * A page that slept while another one took its place sends nothing more in that
 * run: its engine reads what the other one wrote, and decides again.
 */
export function createSender(
  network: SyncNetwork,
  account: OpenAccount,
): Sender {
  const nothing = { status: "none", isOffline: false } as const
  let isSending = () => true
  /**
   * A student whose account a restore erased can join a new one. When that one
   * is deleted, this page keeps what our server lost: joining only fails.
   */
  const isAboutAnother = async (code: ErrorCode, named: string | null) => {
    if (code !== "ACCOUNT_DELETED") return false
    if (named === null) return true
    const { memory } = await account.storage.read([])
    return memory?.account !== named
  }
  /** `accountOf` is the account that a request names. */
  const guard =
    <Request extends readonly unknown[], Answer>(
      call: (...request: Request) => Promise<NetworkAnswer<Answer>>,
      accountOf: (...request: Request) => string | null = () => null,
    ) =>
    async (...request: Request): Promise<NetworkAnswer<Answer>> => {
      if (!isSending() || !account.isOpen()) return nothing
      const asked = readSignedIn()?.signIn ?? null
      const answer = await call(...request)
      if (!account.isOpen()) return nothing
      if (answer.status !== "error") return answer
      const isOther = await isAboutAnother(answer.code, accountOf(...request))
      if (!account.isOpen()) return nothing
      if (isOther) return answer
      return (await account.hear(answer.code, asked)) ? answer : nothing
    }
  return {
    network: {
      sync: guard(network.sync, (request) => request.account),
      readAccount: guard(network.readAccount),
      startAccount: guard(network.startAccount),
      matchCalendars: guard(
        network.matchCalendars,
        (request) => request.account,
      ),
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
