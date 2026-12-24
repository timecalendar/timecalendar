import type { AccountIdentity } from "modules/account/identity/account-identity"
import type { EntityManager } from "typeorm"

/** The two fields that name a login, in `account` and in `closed_account`. */
export type Login = Pick<AccountIdentity, "issuer" | "subject">

/**
 * Makes starting and deleting the account of one login wait for each other,
 * until the end of the transaction, also when no row exists yet to lock.
 *
 * Take it before any row, the one of `account` included, or two requests can
 * wait for each other for ever. Then read `account` and `closed_account` again:
 * what was read before the lock may have changed.
 */
export const lockLogin = async (
  manager: EntityManager,
  { issuer, subject }: Login,
): Promise<void> => {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
    `account:${issuer}\n${subject}`,
  ])
}
