import { HttpException } from "@nestjs/common"
import {
  ACCOUNT_ERRORS,
  AccountError,
  AccountErrorCode,
} from "modules/account/errors/account-error.model"

/** The only way for a route of accounts or sync to answer an error. */
export class AccountException extends HttpException {
  constructor(readonly code: AccountErrorCode) {
    const { status, message } = ACCOUNT_ERRORS[code]
    const body: AccountError = { statusCode: status, code, message }
    super(body, status)
  }
}
