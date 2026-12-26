import { getQueueToken } from "@nestjs/bullmq"
import type { ModuleRef } from "@nestjs/core"
import type { ObservableCallback } from "@opentelemetry/api"
import meter from "config/observability/meter"
import { QueueDepthService } from "modules/job-run/services/queue-depth.service"

describe("QueueDepthService", () => {
  const getJobCounts = jest.fn()
  const observe = jest.fn()
  let callbacks: ObservableCallback[]
  const read = () =>
    Promise.all(callbacks.map(async (callback) => callback({ observe })))

  beforeEach(() => {
    observe.mockClear()
    callbacks = []
    jest.spyOn(meter, "createObservableGauge").mockReturnValue({
      addCallback: (callback: ObservableCallback) => {
        callbacks.push(callback)
      },
      removeCallback: jest.fn(),
    })
    const get = (token: string) => ({
      getJobCounts: () => getJobCounts(token),
    })
    new QueueDepthService({ get } as unknown as ModuleRef).onModuleInit()
  })

  it("publishes each state of each queue, also the empty ones", async () => {
    getJobCounts.mockImplementation((token: string) =>
      Promise.resolve(
        token === getQueueToken("notifications")
          ? { waiting: 7, failed: 2 }
          : {},
      ),
    )

    await read()

    expect(observe).toHaveBeenCalledTimes(3 * 6)
    expect(observe).toHaveBeenCalledWith(7, {
      queue: "notifications",
      state: "waiting",
    })
    expect(observe).toHaveBeenCalledWith(0, { queue: "sync", state: "active" })
  })

  it("still publishes the other queues when one does not answer", async () => {
    getJobCounts.mockImplementation((token: string) =>
      token === getQueueToken("sync")
        ? Promise.reject(new Error("connection lost"))
        : Promise.resolve({ waiting: 1 }),
    )

    await read()

    expect(observe).toHaveBeenCalledTimes(2 * 6)
  })
})
