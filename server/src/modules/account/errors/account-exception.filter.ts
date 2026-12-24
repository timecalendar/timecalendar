import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from "@nestjs/common"
import type { Response } from "express"
import { AccountException } from "modules/account/errors/account.exception"
import { markAnswer } from "config/observability/account-requests"
import type { AccountErrorCode } from "modules/account/errors/account-error.model"

const CODES: Record<number, AccountErrorCode | undefined> = {
  400: "INVALID_REQUEST",
  401: "UNAUTHENTICATED",
  413: "TOO_LARGE",
  429: "TOO_MANY_REQUESTS",
}

/**
 * Gives our shape to the errors Nest throws by itself: a refused body, a wrong
 * id in the address, too many requests. Any other error keeps its own shape,
 * which a device reads as "try later".
 */
@Catch(HttpException)
export class AccountExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const code = CODES[exception.getStatus()]
    const known =
      exception instanceof AccountException || !code
        ? exception
        : new AccountException(code)
    const response = host.switchToHttp().getResponse<Response>()
    if (known instanceof AccountException) markAnswer(response, known.code)
    response.status(known.getStatus()).json(known.getResponse())
  }
}
