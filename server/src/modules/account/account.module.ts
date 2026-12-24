import { Module } from "@nestjs/common"
import { AccountController } from "modules/account/controllers/account.controller"
import { AccountDeletionModule } from "modules/account/deletion/account-deletion.module"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"

@Module({
  imports: [AccountIdentityModule, AccountDeletionModule],
  controllers: [AccountController],
})
export class AccountModule {}
