import { readSignedIn } from "@/modules/sync/session/accountMarker"
import { type AccountOffer, readAccountOffer } from "./accountServerFns"

const PATIENCE_MS = 10_000

export type Offer = AccountOffer & {
  /** The sign-in of this browser when it was asked. */
  asked: string | null
}

/** Null when our server does not answer. */
export async function readOffer(): Promise<Offer | null> {
  const asked = readSignedIn()?.signIn ?? null
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS)
    return { ...(await readAccountOffer({ signal })), asked }
  } catch {
    return null
  }
}
