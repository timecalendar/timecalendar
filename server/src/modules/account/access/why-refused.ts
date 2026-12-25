import type { Login } from "modules/account/login-lock"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import type { EntityManager } from "typeorm"

/**
 * Why this person cannot use the account that a request names. Ask only when it
 * is not the open account of theirs. The answer is always about the one named.
 *
 * `ACCOUNT_DELETED` only when it was theirs and was deleted: a browser then
 * erases its data. A device with an account that exists nowhere kept its data
 * through a restore, and may start again, also when this login has started or
 * deleted another account since. One with an account that exists otherwise shows
 * the data of somebody else: it must stop.
 */
export const whyRefused = async (
  manager: EntityManager,
  { issuer, subject }: Login,
  named: string,
) => {
  // In this order: a deletion fills the second when it empties the first.
  const isOpen = await manager.existsBy(Account, { id: named })
  const closed = await manager.findOneBy(ClosedAccount, { id: named })
  if (closed && closed.issuer === issuer && closed.subject === subject)
    return "ACCOUNT_DELETED"
  return isOpen || closed ? "OTHER_ACCOUNT" : "ACCOUNT_NOT_STARTED"
}
