import type { KeptAccount } from "../../sync/session/accountMarker"
import type { TableAccess } from "./workspaceBackend"
import type { MetaRow } from "./workspaceRows"

// What this browser held is given to an account in one transaction, which also
// writes here to whom. From then on no write reaches this database: a tab that
// did not hear of it would save an edit that nobody reads.

export const GIVEN_KEY = "givenToAccount"

export type GivenTo = Pick<KeptAccount, "database" | "person" | "since">

export const givenRow = (given: GivenTo): MetaRow => ({
  key: GIVEN_KEY,
  value: given,
})

export const readGiven = async ({ all }: Pick<TableAccess, "all">) =>
  ((await all("meta")).find(({ key }) => key === GIVEN_KEY)?.value ??
    null) as GivenTo | null

/** The edit belongs to the account, or to what this browser has once it left. */
export class GivenToAccountError extends Error {
  override name = "GivenToAccountError"
}
