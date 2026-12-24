import { Module } from "@nestjs/common"
import { AccountDeletionController } from "modules/account/deletion/controllers/account-deletion.controller"
import { AccountSessionsController } from "modules/account/deletion/controllers/account-sessions.controller"
import { ClosedAccountController } from "modules/account/deletion/controllers/closed-account.controller"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"

/** Everything that ends something: an account, a login, the other sessions. */
@Module({
  imports: [AccountIdentityModule],
  controllers: [
    AccountDeletionController,
    AccountSessionsController,
    ClosedAccountController,
  ],
})
export class AccountDeletionModule {}
