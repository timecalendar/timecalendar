import { Module } from "@nestjs/common"
import { FirebaseModule } from "modules/firebase/firebase.module"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { DailyRefreshSchedulerService } from "modules/notifier/jobs/daily-refresh-scheduler.service"
import { DailyRefreshJob } from "modules/notifier/jobs/daily-refresh.job"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierService } from "modules/notifier/services/notifier.service"
import { PushDeliveryCoordinator } from "modules/notifier/services/push-delivery-coordinator"

@Module({
  imports: [FirebaseModule, NotificationSubscriptionModule],
  providers: [
    NotifierService,
    PushDeliveryCoordinator,
    SendPushJob,
    DailyRefreshJob,
    DailyRefreshSchedulerService,
  ],
  controllers: [],
  exports: [NotifierService, PushDeliveryCoordinator],
})
export class NotifierModule {}
