import type { SignInIdentity } from "@timecalendar/client-core/sync"
import type { ReadTableAccess } from "./workspaceBackend"
import type { MetaRow } from "./workspaceRows"

// The account kept in this browser: there is one at most, and this row of the
// browser's own database is what says so. While it is there no write reaches
// that database, which keeps what the student had before the account.

export type KeptAccount = {
  /** The name of its database. */
  database: string
  /** `SignInIdentity.person`: nobody else ever opens this database. */
  person: string
  /** Since when the calendar of before is closed. */
  since: string
  /** To say who it is without network, and to sign in the same way again. */
  identity?: SignInIdentity
}

export const GIVEN_KEY = "givenToAccount"

export const givenRow = (given: KeptAccount): MetaRow => ({
  key: GIVEN_KEY,
  value: given,
})

export const readGiven = async ({
  all,
  get,
}: Pick<ReadTableAccess, "all" | "get">) =>
  ((get
    ? (await get("meta", GIVEN_KEY))?.value
    : (await all("meta")).find(({ key }) => key === GIVEN_KEY)?.value) ??
    null) as KeptAccount | null
