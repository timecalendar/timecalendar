import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  UseGuards,
} from "@nestjs/common"
import { ApiBearerAuth } from "@nestjs/swagger"
import {
  AccountIdentityGuard,
  type RequestWithIdentity,
} from "modules/account/identity/account-identity.guard"

/** The route answers only to a person who signed in. */
export const SignedInRoute = () =>
  applyDecorators(UseGuards(AccountIdentityGuard), ApiBearerAuth())

/** The person of the request, on a `@SignedInRoute()`. */
export const SignedInPerson = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const { accountIdentity } = context
      .switchToHttp()
      .getRequest<RequestWithIdentity>()
    if (!accountIdentity) {
      throw new Error("@SignedInPerson() needs @SignedInRoute()")
    }
    return accountIdentity
  },
)
