import { Module } from "@nestjs/common"
import { DataRetentionJob } from "modules/data-retention/jobs/data-retention.job"
import { DataRetentionSchedulerStateService } from "modules/data-retention/jobs/data-retention-scheduler-state.service"
import { DataRetentionRepository } from "modules/data-retention/repositories/data-retention.repository"
import { DataRetentionMetricsService } from "modules/data-retention/services/data-retention-metrics.service"
import { DataRetentionService } from "modules/data-retention/services/data-retention.service"

@Module({
  providers: [
    DataRetentionRepository,
    DataRetentionMetricsService,
    DataRetentionService,
    DataRetentionJob,
    DataRetentionSchedulerStateService,
  ],
  exports: [DataRetentionService],
})
export class DataRetentionModule {}
