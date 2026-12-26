import { Module } from "@nestjs/common"
import { DiscoveryModule } from "@nestjs/core"
import { JobEventsListenerService } from "modules/job-run/services/job-events-listener.service"
import { QueueDepthService } from "modules/job-run/services/queue-depth.service"

@Module({
  imports: [DiscoveryModule],
  providers: [JobEventsListenerService, QueueDepthService],
})
export class JobRunModule {}
