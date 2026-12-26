import { Module } from "@nestjs/common"
import { JobEventsListenerService } from "modules/job-run/services/job-events-listener.service"
import { QueueDepthService } from "modules/job-run/services/queue-depth.service"

@Module({
  providers: [JobEventsListenerService, QueueDepthService],
  exports: [JobEventsListenerService],
})
export class JobRunModule {}
