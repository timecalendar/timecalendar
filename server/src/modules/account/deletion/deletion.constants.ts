import type { ClosedAccount } from "modules/account/models/closed-account.entity"
import { type FindOptionsWhere, IsNull, Not } from "typeorm"

export const ACCOUNT_DELETION_JOB = "account_deletion"
export const UNUSED_ACCOUNTS_JOB = "unused_accounts"
export const UNUSED_LOGINS_JOB = "unused_logins"

/** After this many, what fails is not one person: the run stops. */
export const MAX_FAILURES_IN_A_ROW = 10

/**
 * The deletions with something left to do. A row that names nobody has no login
 * to erase any more.
 */
export const UNFINISHED: FindOptionsWhere<ClosedAccount>[] = [
  { recordWrittenAt: IsNull() },
  { loginErasedAt: IsNull(), issuer: Not(IsNull()) },
]
