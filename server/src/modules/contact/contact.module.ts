import { Module } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { CalendarFailure } from "modules/calendar-sync/models/calendar-failure.entity"
import { CalendarFailureRepository } from "modules/calendar-sync/repositories/calendar-failure.repository"
import { ContactController } from "modules/contact/controllers/contact.controller"
import { createConfiguredFeedbackProvider } from "modules/contact/providers/create-feedback-provider"
import { FEEDBACK_PROVIDER_TOKEN } from "modules/contact/providers/feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import { ContactService } from "modules/contact/services/contact.service"

@Module({
  imports: [TypeOrmModule.forFeature([CalendarFailure])],
  controllers: [ContactController],
  providers: [
    {
      provide: FEEDBACK_PROVIDER_TOKEN,
      useFactory: createConfiguredFeedbackProvider,
    },
    CalendarFailureRepository,
    ContactMetricsService,
    ContactService,
  ],
})
export class ContactModule {}
