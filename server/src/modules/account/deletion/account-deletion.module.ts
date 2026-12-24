import { SharedRateLimitModule } from "@lyrolab/nest-shared/rate-limit"
import { Module } from "@nestjs/common"
import { AccountDeletionController } from "modules/account/deletion/controllers/account-deletion.controller"
import { AccountSessionsController } from "modules/account/deletion/controllers/account-sessions.controller"
import { ClosedAccountController } from "modules/account/deletion/controllers/closed-account.controller"
import {
  DELETION_SETTINGS,
  deletionSettingsFromEnv,
} from "modules/account/deletion/deletion-settings"
import { DeletionStartService } from "modules/account/deletion/jobs/deletion-start.service"
import {
  AccountDeletionJob,
  UnusedAccountsJob,
  UnusedLoginsJob,
} from "modules/account/deletion/jobs/deletion.jobs"
import { AppleAccess } from "modules/account/deletion/outside/apple-access"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { LoginAdmin } from "modules/account/deletion/outside/login-admin"
import { UnusedAccountMail } from "modules/account/deletion/outside/unused-account-mail"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { AccountSessionsService } from "modules/account/deletion/services/account-sessions.service"
import { ClosedAccountsService } from "modules/account/deletion/services/closed-accounts.service"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import { UnusedLoginsService } from "modules/account/deletion/services/unused-logins.service"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"

/** Everything that ends something: an account, a login, the other sessions. */
@Module({
  imports: [AccountIdentityModule, SharedRateLimitModule.forRoot()],
  controllers: [
    AccountDeletionController,
    AccountSessionsController,
    ClosedAccountController,
  ],
  providers: [
    { provide: DELETION_SETTINGS, useFactory: deletionSettingsFromEnv },
    AccountDeletionRepository,
    AppleAccess,
    DeletionRecords,
    LoginAdmin,
    UnusedAccountMail,
    AccountDeletionService,
    AccountSessionsService,
    ClosedAccountsService,
    UnusedAccountsService,
    UnusedLoginsService,
    AccountDeletionJob,
    UnusedAccountsJob,
    UnusedLoginsJob,
    DeletionStartService,
  ],
  exports: [AccountDeletionService],
})
export class AccountDeletionModule {}
