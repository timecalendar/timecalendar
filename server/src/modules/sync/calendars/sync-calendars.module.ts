import { Module } from "@nestjs/common"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import { CalendarMatchesController } from "modules/sync/calendars/controllers/calendar-matches.controller"

/** The link between an account and the calendars of the server. */
@Module({
  imports: [AccountIdentityModule],
  controllers: [CalendarMatchesController],
})
export class SyncCalendarsModule {}
