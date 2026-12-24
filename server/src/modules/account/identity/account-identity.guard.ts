import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common"
import type { Request, Response } from "express"
import { AccountException } from "modules/account/errors/account.exception"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"

export type RequestWithIdentity = Request & {
  accountIdentity?: AccountIdentity
}

@Injectable()
export class AccountIdentityGuard implements CanActivate {
  constructor(private readonly verifier: AccountTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp()
    // The answer is about one person: nothing on the way keeps it.
    http.getResponse<Response>().setHeader("Cache-Control", "no-store")
    const request = http.getRequest<RequestWithIdentity>()
    const token = /^Bearer ([^\s]+)$/i.exec(
      request.headers.authorization ?? "",
    )?.[1]
    const identity = token ? await this.verifier.verify(token) : null
    if (!identity) throw new AccountException("UNAUTHENTICATED")
    request.accountIdentity = identity
    return true
  }
}
