import { createHash } from "node:crypto"
import type { Login } from "modules/account/login-lock"

/** `getPerson` of `client-core/src/sync/contract/routes.ts`: keep them equal. */
export const getPerson = ({ issuer, subject }: Login): string =>
  createHash("sha256")
    .update(`${issuer}\n${subject}`)
    .digest("hex")
    .slice(0, 32)
