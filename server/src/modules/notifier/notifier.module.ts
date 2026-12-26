import { Module } from "@nestjs/common"
import { FirebaseModule } from "modules/firebase/firebase.module"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { DailyRefreshSchedulerService } from "modules/notifier/jobs/daily-refresh-scheduler.service"
import { DailyRefreshJob } from "modules/notifier/jobs/daily-refresh.job"
import { SendPushJob } from "modules/notifier/jobs/send-push.job"
import { NotifierService } from "modules/notifier/services/notifier.service"

@Module({
  imports: [FirebaseModule, NotificationSubscriptionModule],
  providers: [
    NotifierService,
    SendPushJob,
    DailyRefreshJob,
    DailyRefreshSchedulerService,
  ],
  controllers: [],
  exports: [NotifierService],
})
export class NotifierModule {}
