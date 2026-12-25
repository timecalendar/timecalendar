import { Module } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { CalendarV1Controller } from "modules/calendar/controllers/calendar-v1.controller"
import { CalendarController } from "modules/calendar/controllers/calendar.controller"
import { CalendarEventHelper } from "modules/calendar/helpers/calendar-event.helper"
import { CalendarHelper } from "modules/calendar/helpers/calendar.helper"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarContentRepository } from "modules/calendar/repositories/calendar-content.repository"
import { CalendarRefreshRepository } from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"
import { CalendarService } from "modules/calendar/services/calendar.service"
import { SubjectModule } from "modules/subject/subject.module"

@Module({
  imports: [
    TypeOrmModule.forFeature([Calendar, CalendarContent, CalendarRefresh]),
    SubjectModule,
  ],
  providers: [
    CalendarService,
    CalendarRefreshService,
    CalendarRepository,
    CalendarRefreshRepository,
    CalendarContentRepository,
    CalendarHelper,
    CalendarEventHelper,
  ],
  controllers: [CalendarController, CalendarV1Controller],
  exports: [
    CalendarService,
    CalendarRefreshService,
    // Exported for cross-module data access (calendar-sync, notification-
    // subscription). Routing these through a service method is a broader
    // repository-pattern refactor, deferred from this infra-adoption PR.
    // oxlint-disable-next-line nestjs-architecture/no-export-repository-in-module
    CalendarRepository,
    // oxlint-disable-next-line nestjs-architecture/no-export-repository-in-module
    CalendarContentRepository,
    CalendarHelper,
    CalendarEventHelper,
  ],
})
export class CalendarModule {}
