import { metrics } from "@opentelemetry/sdk-node"
import { exporters } from "./exporters"

const { AggregationTemporality, InstrumentType } = metrics

it.each([
  [InstrumentType.COUNTER, AggregationTemporality.DELTA],
  [InstrumentType.OBSERVABLE_COUNTER, AggregationTemporality.DELTA],
  [InstrumentType.HISTOGRAM, AggregationTemporality.DELTA],
  // The number of database connections, and the memory of the process.
  [InstrumentType.UP_DOWN_COUNTER, AggregationTemporality.CUMULATIVE],
  [
    InstrumentType.OBSERVABLE_UP_DOWN_COUNTER,
    AggregationTemporality.CUMULATIVE,
  ],
])("sends a %s with the temporality %s", async (type, temporality) => {
  const exporter = exporters.metric("http://localhost:4317")
  expect(exporter.selectAggregationTemporality?.(type)).toBe(temporality)
  await exporter.shutdown()
})
