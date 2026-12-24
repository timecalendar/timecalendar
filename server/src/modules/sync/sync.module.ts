import { SharedRateLimitModule } from "@lyrolab/nest-shared/rate-limit"
import { Module } from "@nestjs/common"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import { SyncCalendarsModule } from "modules/sync/calendars/sync-calendars.module"
import { SyncCleanupJob } from "modules/sync/cleanup/sync-cleanup.job"
import { SyncCleanupSchedulerService } from "modules/sync/cleanup/sync-cleanup-scheduler.service"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"
import { SyncController } from "modules/sync/controllers/sync.controller"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import { SyncCleanupRepository } from "modules/sync/repositories/sync-cleanup.repository"
import { SyncService } from "modules/sync/engine/sync.service"
import { SyncMetrics } from "modules/sync/report/sync-metrics.service"
import { identifyPerson } from "modules/sync/sync-rate-limit"

@Module({
  imports: [
    AccountIdentityModule,
    SyncCalendarsModule,
    SharedRateLimitModule.forRoot({ identify: identifyPerson }),
  ],
  controllers: [SyncController],
  providers: [
    SyncService,
    SyncRepository,
    SyncCleanupRepository,
    SyncMetrics,
    SyncCleanupService,
    SyncCleanupJob,
    SyncCleanupSchedulerService,
  ],
  exports: [SyncService],
})
export class SyncModule {}
