import { RateLimit, type RateLimitRule } from "@lyrolab/nest-shared/rate-limit"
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
 * account comes from the token. When it is not the open one that the body names,
 * nothing of either is read, and the answer is about the one named:
 * `ACCOUNT_DELETED` only if it was the account of this login and was deleted,
 * `OTHER_ACCOUNT` if it exists otherwise, open or deleted, and
 * `ACCOUNT_NOT_STARTED` if it exists nowhere, also when this login is closed.
 *
 * The guards run in this order: the token, the limit, the account. The limit
 * counts the person of the token, and also the requests that the last guard
 * refuses: each of those reads the database.
 */
export const NamedAccountRoute = (limit: RateLimitRule) =>
  applyDecorators(
    SignedInRoute(),
    RateLimit(limit),
    UseGuards(NamedAccountGuard),
  )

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
