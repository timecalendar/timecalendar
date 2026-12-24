import { Module } from "@nestjs/common"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import { SyncCalendarsModule } from "modules/sync/calendars/sync-calendars.module"
import { SyncController } from "modules/sync/controllers/sync.controller"

@Module({
  imports: [AccountIdentityModule, SyncCalendarsModule],
  controllers: [SyncController],
})
export class SyncModule {}
