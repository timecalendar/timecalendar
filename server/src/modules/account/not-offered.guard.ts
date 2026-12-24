import { applyDecorators, CanActivate, UseGuards } from "@nestjs/common"
import { AccountException } from "modules/account/errors/account.exception"

export class NotOfferedGuard implements CanActivate {
  canActivate(): never {
    throw new AccountException("NOT_OFFERED")
  }
}

/**
 * For a whole controller whose ticket is not built. It answers before anything
 * about the person or the request is read. The ticket that writes the routes
 * removes this line, and moves them in `account-routes.test.ts`.
 */
export const NotOffered = () => applyDecorators(UseGuards(NotOfferedGuard))
