import { createHash } from "node:crypto"

/** How the log lines of a sync name an account: a hash of its id. */
export const logNameOf = (accountId: string): string =>
  createHash("sha256")
    .update(accountId.toLowerCase())
    .digest("hex")
    .slice(0, 12)
