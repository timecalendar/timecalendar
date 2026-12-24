import { OutsideError } from "modules/account/deletion/outside/outside-error"
import {
  SyncDatabaseError,
  withoutContent,
} from "modules/sync/engine/sync-database-error"
import { toErrorType } from "modules/shared/utils/to-error-type"

/** An answer to the operator. It never repeats what they typed. */
export class SupportError extends Error {
  override readonly name = "SupportError"
}

/** The only three errors whose message was written without a student's text. */
const SAFE = [SupportError, OutsideError, SyncDatabaseError]

/** What a command prints of any error. An unknown one can carry a whole row. */
export const describeForSupport = (error: unknown): string => {
  const cleaned = withoutContent(error)
  return cleaned instanceof Error &&
    SAFE.some((safe) => cleaned instanceof safe)
    ? cleaned.message
    : `Something failed (${toErrorType(cleaned)})`
}
