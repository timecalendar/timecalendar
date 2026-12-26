import {
  type Attributes,
  metrics,
  type MetricOptions,
  type ObservableResult,
} from "@opentelemetry/api"

/** Above this many label sets, a metric counts the new ones together. The SDK does it at 2,000. */
export const MAX_SERIES = 1_500
const OVERFLOW: Attributes = { "otel.metric.overflow": true }

type Series = Map<string, { labels: Attributes; value: number }>

const otelMeter = metrics.getMeter("default")
// By name: two callers of one name must add up, and not hide each other.
const known = new Map<string, Series>()

const keyOf = (labels: Attributes) =>
  JSON.stringify(
    Object.entries(labels)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )

const createSeries = (
  name: string,
  observe: (read: (result: ObservableResult) => void) => void,
) => {
  const existing = known.get(name)
  const series: Series = existing ?? new Map()
  if (!existing) {
    known.set(name, series)
    observe((result) => {
      for (const { labels, value } of series.values())
        result.observe(value, labels)
    })
  }

  return (step: number, labels: Attributes = {}) => {
    const key = keyOf(labels)
    const current = series.get(key)
    if (current) {
      current.value += step
      return
    }
    if (series.size < MAX_SERIES) {
      series.set(key, { labels: { ...labels }, value: step })
      return
    }
    const overflow = series.get("overflow")
    if (overflow) overflow.value += step
    else series.set("overflow", { labels: OVERFLOW, value: step })
  }
}

/**
 * Makes every metric of the server. Two instruments differ from the ones of
 * OpenTelemetry, because of how the collector works; see "Metrics" in the README.
 */
const meter = {
  /**
   * A counter that is sent every minute, also when nothing happened. The
   * collector forgets a series after 5 minutes of silence and starts it again at
   * 0: with a plain counter, most of the rare events were never seen.
   */
  createCounter(name: string, options?: MetricOptions) {
    const add = createSeries(name, (read) =>
      otelMeter.createObservableCounter(name, options).addCallback(read),
    )
    return {
      add: (value: number, labels?: Attributes) => {
        if (value >= 0) add(value, labels)
      },
    }
  },

  /** How many there are now. It sends the number, and never the steps. */
  createLevel(name: string, options?: MetricOptions) {
    return {
      add: createSeries(name, (read) =>
        otelMeter.createObservableGauge(name, options).addCallback(read),
      ),
    }
  },

  createHistogram: (name: string, options?: MetricOptions) =>
    otelMeter.createHistogram(name, options),

  createObservableGauge: (name: string, options?: MetricOptions) =>
    otelMeter.createObservableGauge(name, options),
}

export default meter
