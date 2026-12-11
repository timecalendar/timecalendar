import { Module } from "@nestjs/common"
import { ContactController } from "modules/contact/controllers/contact.controller"
import { createConfiguredFeedbackProvider } from "modules/contact/providers/create-feedback-provider"
import { FEEDBACK_PROVIDER_TOKEN } from "modules/contact/providers/feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import { ContactService } from "modules/contact/services/contact.service"

@Module({
  controllers: [ContactController],
  providers: [
    {
      provide: FEEDBACK_PROVIDER_TOKEN,
      useFactory: createConfiguredFeedbackProvider,
    },
    ContactMetricsService,
    ContactService,
  ],
})
export class ContactModule {}
