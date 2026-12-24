import { JobProcessor, JobProcessorInterface } from "@lyrolab/nest-shared/queue"
import { Injectable } from "@nestjs/common"
import { DATA_RETENTION_CRON } from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import { DATA_RETENTION_JOB } from "modules/data-retention/data-retention.constants"
import { DataRetentionService } from "modules/data-retention/services/data-retention.service"
import { runWhileScheduled } from "modules/shared/helpers/run-while-scheduled"

@Injectable()
@JobProcessor({
  name: DATA_RETENTION_JOB,
  cron: DATA_RETENTION_CRON || undefined,
  queue: DEFAULT_QUEUE,
})
export class DataRetentionJob implements JobProcessorInterface {
  constructor(private readonly dataRetentionService: DataRetentionService) {}

  async process() {
    await runWhileScheduled(DATA_RETENTION_JOB, DATA_RETENTION_CRON, () =>
      this.dataRetentionService.runAll(),
    )
  }
}
