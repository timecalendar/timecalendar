import { toErrorType } from "modules/shared/utils/to-error-type"

/**
 * Something outside the server did not do what was asked. The message is
 * written in the log, so it names nobody and repeats no answer.
 */
export class OutsideError extends Error {
  override readonly name = "OutsideError"
}

/**
 * What a log or a job may say of any error. The message of an unknown one can
 * hold the id of a login or the parameters of a query.
 */
export const describeSafely = (error: unknown): string =>
  error instanceof OutsideError ? error.message : toErrorType(error)
