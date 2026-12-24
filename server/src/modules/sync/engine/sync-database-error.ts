import { QueryFailedError } from "typeorm"

/**
 * An error of Postgres without what a student wrote. The original holds the
 * parameters of the query, and often a whole row in its message.
 */
export class SyncDatabaseError extends Error {
  readonly name = "SyncDatabaseError"
}

/** To be thrown in place of `error`, which must go no further. */
export const withoutContent = (error: unknown): unknown => {
  if (!(error instanceof QueryFailedError)) return error
  const { code } = error.driverError as { code?: unknown }
  return new SyncDatabaseError(
    `Postgres refused a query (${typeof code === "string" ? code : "no code"})`,
  )
}
