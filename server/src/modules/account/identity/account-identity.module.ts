import { Module } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import { KeycloakTokenVerifier } from "modules/account/identity/keycloak-token-verifier"
import {
  LOGIN_SERVER,
  loginServerFromEnv,
} from "modules/account/identity/login-server"
import { Account } from "modules/account/models/account.entity"
import { AccountRepository } from "modules/account/repositories/account.repository"
import { AccountService } from "modules/account/services/account.service"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"

/**
 * Imported by every module with a `@SignedInRoute()`, a `@NamedAccountRoute()`
 * or `@RequiresSync()`: it gives what their guards need.
 */
@Module({
  imports: [ClientConfigurationModule, TypeOrmModule.forFeature([Account])],
  providers: [
    { provide: LOGIN_SERVER, useFactory: loginServerFromEnv },
    { provide: AccountTokenVerifier, useClass: KeycloakTokenVerifier },
    AccountRepository,
    AccountService,
  ],
  exports: [AccountTokenVerifier, AccountService, ClientConfigurationModule],
})
export class AccountIdentityModule {}
