import type { TelemetryExporterFactories } from "@lyrolab/nest-shared/observability"
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-grpc"
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-grpc"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-grpc"
import { metrics } from "@opentelemetry/sdk-node"

const { AggregationTemporality, InstrumentType } = metrics

/**
 * The exporter of nest-shared sends the changes of every metric, also of the
 * ones that go up and down (connections, memory). The collector then adds the
 * changes of all pods and keeps those of a pod that died: it showed -3
 * connections. Here these metrics send their value.
 */
class MetricExporter extends OTLPMetricExporter {
  selectAggregationTemporality(type: metrics.InstrumentType) {
    return type === InstrumentType.UP_DOWN_COUNTER ||
      type === InstrumentType.OBSERVABLE_UP_DOWN_COUNTER
      ? AggregationTemporality.CUMULATIVE
      : AggregationTemporality.DELTA
  }
}

export const exporters: TelemetryExporterFactories = {
  trace: (url) => new OTLPTraceExporter({ url }),
  metric: (url) => new MetricExporter({ url }),
  log: (url) => new OTLPLogExporter({ url }),
}
