import { Module } from "@nestjs/common"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import { CalendarMatchesController } from "modules/sync/calendars/controllers/calendar-matches.controller"
import { CalendarMatchesRepository } from "modules/sync/calendars/repositories/calendar-matches.repository"
import { CalendarMatchesService } from "modules/sync/calendars/services/calendar-matches.service"

/** The link between an account and the calendars of the server. */
@Module({
  imports: [AccountIdentityModule],
  controllers: [CalendarMatchesController],
  providers: [CalendarMatchesRepository, CalendarMatchesService],
})
export class SyncCalendarsModule {}
