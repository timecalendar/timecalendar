import type { RequestWithIdentity } from "modules/account/identity/account-identity.guard"

/** One person has one account. The limiter keeps only a hash of this text. */
export const identifyPerson = (request: unknown): string | null => {
  const { accountIdentity } = request as RequestWithIdentity
  return accountIdentity
    ? `account:${accountIdentity.issuer}\n${accountIdentity.subject}`
    : null
}
