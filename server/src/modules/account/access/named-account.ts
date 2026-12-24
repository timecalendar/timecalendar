import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UseGuards,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { isUUID } from "class-validator"
import { getRequiresSync } from "modules/account/access/requires-sync"
import { AccountException } from "modules/account/errors/account.exception"
import { SignedInRoute } from "modules/account/identity/account-identity.decorators"
import type { RequestWithIdentity } from "modules/account/identity/account-identity.guard"
import type { Account } from "modules/account/models/account.entity"
import { AccountService } from "modules/account/services/account.service"

type RequestWithAccount = RequestWithIdentity & { namedAccount?: Account }

/** Runs after `AccountIdentityGuard`. */
@Injectable()
export class NamedAccountGuard implements CanActivate {
  constructor(
    private readonly accounts: AccountService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithAccount>()
    if (!request.accountIdentity)
      throw new Error("NamedAccountGuard needs AccountIdentityGuard before it")
    const named = readNamedAccount(request.body)
    if (!named) throw new AccountException("INVALID_REQUEST")

    const account = await this.accounts.findNamed(
      request.accountIdentity,
      named,
    )
    // Leaving works for a blocked account too.
    if (account.blockedAt && getRequiresSync(this.reflector, context))
      throw new AccountException("SYNC_PAUSED")

    request.namedAccount = account
    return true
  }
}

const readNamedAccount = (body: unknown): string | null => {
  const account =
    typeof body === "object" && body !== null && "account" in body
      ? body.account
      : null
  return isUUID(account) ? String(account).toLowerCase() : null
}

/**
 * In place of `@SignedInRoute()`, for a route whose body names an `account`. The
 * account comes from the token. When the body names another one, nothing of
 * either account is read, and the answer is `OTHER_ACCOUNT` if the named one
 * exists, open or deleted, or `ACCOUNT_NOT_STARTED` if it exists nowhere.
 */
export const NamedAccountRoute = () =>
  applyDecorators(SignedInRoute(), UseGuards(NamedAccountGuard))

/**
 * The account of the request, on a `@NamedAccountRoute()`. It was read before
 * the transaction of the route: lock its row and read it again before writing.
 */
export const NamedAccount = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const { namedAccount } = context
      .switchToHttp()
      .getRequest<RequestWithAccount>()
    if (!namedAccount)
      throw new Error("@NamedAccount() needs @NamedAccountRoute()")
    return namedAccount
  },
)
