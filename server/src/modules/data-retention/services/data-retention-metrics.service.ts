import { Injectable } from "@nestjs/common"
import meter from "config/observability/meter"
import { RetentionPolicyName } from "modules/data-retention/data-retention.constants"

@Injectable()
export class DataRetentionMetricsService {
  readonly deletedRowsCounter = meter.createCounter(
    "data_retention_deleted_rows_total",
    {
      description:
        "Rows permanently deleted by the unified data retention job (bounded policy label)",
      unit: "{rows}",
    },
  )

  readonly runDurationHistogram = meter.createHistogram(
    "data_retention_run_duration_ms",
    {
      description: "Duration of each data retention policy execution",
      unit: "ms",
    },
  )

  recordPolicyRun(
    policy: RetentionPolicyName,
    deletedRows: number,
    durationMs: number,
    status: "success" | "error",
  ) {
    if (deletedRows > 0) {
      this.deletedRowsCounter.add(deletedRows, { policy })
    }
    this.runDurationHistogram.record(durationMs, { policy, status })
  }
}
