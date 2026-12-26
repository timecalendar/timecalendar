import { metrics as api } from "@opentelemetry/api"
import { metrics } from "@opentelemetry/sdk-node"

const start = async () => {
  const exporter = new metrics.InMemoryMetricExporter(
    metrics.AggregationTemporality.DELTA,
  )
  const provider = new metrics.MeterProvider({
    readers: [new metrics.PeriodicExportingMetricReader({ exporter })],
  })
  api.disable()
  api.setGlobalMeterProvider(provider)
  // A meter that was made before the provider measures nothing.
  jest.resetModules()
  const { default: meter, MAX_SERIES } = await import("./meter")

  /** What one export sends for a metric. */
  const send = async (name: string) => {
    exporter.reset()
    await provider.forceFlush()
    return exporter
      .getMetrics()
      .flatMap(({ scopeMetrics }) => scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .filter(({ descriptor }) => descriptor.name === name)
      .flatMap(({ dataPoints }) =>
        dataPoints.map(({ attributes, value }) => ({ attributes, value })),
      )
  }
  return { meter, MAX_SERIES, send }
}

describe("a counter", () => {
  it("sends what it counted once, then 0 while nothing happens", async () => {
    const { meter, send } = await start()
    const counter = meter.createCounter("rare_total")
    counter.add(2, { result: "ok" })
    counter.add(1, { result: "ok", reason: undefined })
    const sent = async (value: number) =>
      expect(await send("rare_total")).toEqual([
        { attributes: { result: "ok" }, value },
      ])

    await sent(3)
    await sent(0)
    await sent(0)
    counter.add(1, { result: "ok" })
    await sent(1)
  })

  it("adds up what two callers count under one name", async () => {
    const { meter, send } = await start()
    meter.createCounter("shared_total").add(1, { a: 1, b: 2 })
    meter.createCounter("shared_total").add(1, { b: 2, a: 1 })

    expect(await send("shared_total")).toEqual([
      { attributes: { a: 1, b: 2 }, value: 2 },
    ])
  })

  it("never goes down", async () => {
    const { meter, send } = await start()
    const counter = meter.createCounter("total")
    counter.add(5)
    counter.add(-3)
    counter.add(NaN)

    expect(await send("total")).toEqual([{ attributes: {}, value: 5 }])
  })

  it("keeps a bounded number of series, and loses no count", async () => {
    const { meter, MAX_SERIES, send } = await start()
    const counter = meter.createCounter("flooded_total")
    for (let i = 0; i < MAX_SERIES + 500; i++) counter.add(1, { id: i })
    counter.add(1, { id: 0 })

    const series = await send("flooded_total")
    expect(series).toHaveLength(MAX_SERIES + 1)
    expect(series).toContainEqual({ attributes: { id: 0 }, value: 2 })
    expect(series).toContainEqual({
      attributes: { "otel.metric.overflow": true },
      value: 500,
    })
  })
})

it("sends a level as a number, and never as the steps", async () => {
  const { meter, send } = await start()
  const level = meter.createLevel("active")
  level.add(1)
  level.add(1)
  expect(await send("active")).toEqual([{ attributes: {}, value: 2 }])
  level.add(-1)
  expect(await send("active")).toEqual([{ attributes: {}, value: 1 }])
  expect(await send("active")).toEqual([{ attributes: {}, value: 1 }])
})
