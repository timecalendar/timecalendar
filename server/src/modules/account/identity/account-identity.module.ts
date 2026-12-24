import { Module } from "@nestjs/common"
import {
  AccountTokenVerifier,
  RefuseEveryToken,
} from "modules/account/identity/account-token-verifier"

/** Imported by every module that has a `@SignedInRoute()`. */
@Module({
  providers: [{ provide: AccountTokenVerifier, useClass: RefuseEveryToken }],
  exports: [AccountTokenVerifier],
})
export class AccountIdentityModule {}
