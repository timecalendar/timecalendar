import { ApiProperty } from "@nestjs/swagger"

/**
 * Every code of the account and sync routes, with its status and its meaning.
 * A device reads `code` only, and tries later when it does not know it.
 */
export const ACCOUNT_ERRORS = {
  INVALID_REQUEST: {
    status: 400,
    message: "The request is not valid.",
  },
  UNAUTHENTICATED: {
    status: 401,
    message: "The access token is absent or refused.",
  },
  ACCOUNT_NOT_STARTED: {
    status: 404,
    message:
      "This person has no account, or the account named no longer exists.",
  },
  OTHER_ACCOUNT: {
    status: 409,
    message: "The request names the account of somebody else.",
  },
  OTHER_PERSON: {
    status: 409,
    message: "The confirmation with Apple is for somebody else.",
  },
  ACCOUNT_DELETED: {
    status: 410,
    message: "The account was deleted.",
  },
  TOO_LARGE: {
    status: 413,
    message: "The request is too large.",
  },
  UPDATE_REQUIRED: {
    status: 426,
    message: "This version of the app is too old for sync.",
  },
  TOO_MANY_REQUESTS: {
    status: 429,
    message: "Too many requests. Retry-After says how long to wait.",
  },
  SYNC_PAUSED: {
    status: 503,
    message: "Sync is paused.",
  },
  NEW_ACCOUNTS_PAUSED: {
    status: 503,
    message: "No new account can start for now.",
  },
  NOT_OFFERED: {
    status: 503,
    message: "This service is not offered yet.",
  },
} as const

export type AccountErrorCode = keyof typeof ACCOUNT_ERRORS

export class AccountError {
  @ApiProperty({ type: "integer", example: 409 })
  statusCode: number

  @ApiProperty({
    type: String,
    description: `The only field a device reads. A code it does not know means "try later". Known today: ${Object.keys(
      ACCOUNT_ERRORS,
    ).join(", ")}.`,
    example: "OTHER_ACCOUNT",
  })
  code: string

  @ApiProperty({ type: String, description: "For a developer, in English." })
  message: string
}
