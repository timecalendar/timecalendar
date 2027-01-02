import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common"
import { API_TOKEN } from "config/constants"
import type { Request } from "express"

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>()

    const header = request.headers.authorization

    if (!header) {
      return false
    }

    const auth = header.split(" ")

    // We only allow bearer
    if (auth[0].toLowerCase() !== "bearer") {
      return false
    }

    return API_TOKEN !== "" && auth[1] === API_TOKEN
  }
}
