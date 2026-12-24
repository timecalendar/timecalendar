import type { Login } from "modules/account/login-lock"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import type { EntityManager } from "typeorm"

/**
 * Why this person cannot use the account that a request names. Ask only when it
 * is not theirs.
 *
 * A device with an account that exists nowhere kept its data through a restore,
 * and may start again, also when the person has another account by now. One with
 * an account that exists shows the data of somebody else: it must stop.
 */
export const whyRefused = async (
  manager: EntityManager,
  { issuer, subject }: Login,
  named: string,
) => {
  if (await manager.existsBy(ClosedAccount, { issuer, subject }))
    return "ACCOUNT_DELETED"
  // In this order: a deletion fills the second when it empties the first.
  const exists =
    (await manager.existsBy(Account, { id: named })) ||
    (await manager.existsBy(ClosedAccount, { id: named }))
  return exists ? "OTHER_ACCOUNT" : "ACCOUNT_NOT_STARTED"
}
