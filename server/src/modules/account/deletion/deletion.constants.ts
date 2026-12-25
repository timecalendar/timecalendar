import type { ClosedAccount } from "modules/account/models/closed-account.entity"
import { type FindOptionsWhere, IsNull, Not } from "typeorm"

export const ACCOUNT_DELETION_JOB = "account_deletion"
export const UNUSED_ACCOUNTS_JOB = "unused_accounts"
export const UNUSED_LOGINS_JOB = "unused_logins"

/** After this many, what fails is not one person: the run stops. */
export const MAX_FAILURES_IN_A_ROW = 10

/**
 * Accounts found in one run that nobody can be written to. With more, a wrong
 * or restored login server is more likely, and their 30 days do not start. It
 * is no setting on purpose: a person must look before anyone raises it.
 */
export const MAX_UNREACHABLE = 10

/**
 * The deletions with something left to do. A row that names nobody has no login
 * to erase any more.
 */
export const UNFINISHED: FindOptionsWhere<ClosedAccount>[] = [
  { recordWrittenAt: IsNull() },
  { loginErasedAt: IsNull(), issuer: Not(IsNull()) },
]
