import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import {
  CLIENT_HEADER,
  parseClient,
} from "config/observability/client-requests"
import type { Request } from "express"
import { AccountException } from "modules/account/errors/account.exception"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"

export interface RequiresSyncOptions {
  /** The route answers an app that is too old to sync. */
  anyVersion?: boolean
}

const REQUIRES_SYNC = Symbol("REQUIRES_SYNC")

/** The options of `@RequiresSync()`, or undefined on a route without it. */
export const getRequiresSync = (
  reflector: Reflector,
  context: ExecutionContext,
) =>
  reflector.getAllAndOverride<RequiresSyncOptions | undefined>(REQUIRES_SYNC, [
    context.getHandler(),
    context.getClass(),
  ])

@Injectable()
export class RequiresSyncGuard implements CanActivate {
  constructor(
    private readonly switches: AccountSwitches,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (getRequiresSync(this.reflector, context)?.anyVersion) {
      if (await this.switches.isSyncOn()) return true
      throw new AccountException("SYNC_PAUSED")
    }
    const request = context.switchToHttp().getRequest<Request>()
    const access = await this.switches.getSyncAccess(
      parseClient(request.get(CLIENT_HEADER)),
    )
    if (access === "paused") throw new AccountException("SYNC_PAUSED")
    if (access === "too_old") throw new AccountException("UPDATE_REQUIRED")
    return true
  }
}

/**
 * For a whole controller, in place of `@NotOffered()`. Its routes answer
 * `SYNC_PAUSED` when sync is off, and `UPDATE_REQUIRED` to an app that is too
 * old, before anything about the person or the request is read. An account
 * blocked by support is paused as well, with `@NamedAccountRoute()`.
 *
 * Never on a route that signs out or deletes: leaving always works.
 */
export const RequiresSync = (options: RequiresSyncOptions = {}) =>
  applyDecorators(
    SetMetadata(REQUIRES_SYNC, options),
    UseGuards(RequiresSyncGuard),
  )
