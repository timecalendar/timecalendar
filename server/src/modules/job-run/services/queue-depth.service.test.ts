import { getQueueToken } from "@nestjs/bullmq"
import type { ModuleRef } from "@nestjs/core"
import type { ObservableCallback } from "@opentelemetry/api"
import meter from "config/observability/meter"
import { QueueDepthService } from "modules/job-run/services/queue-depth.service"

describe("QueueDepthService", () => {
  const getJobCounts = jest.fn()
  const observe = jest.fn()
  let read: ObservableCallback

  beforeEach(() => {
    jest.spyOn(meter, "createObservableGauge").mockReturnValue({
      addCallback: (callback: ObservableCallback) => {
        read = callback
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

    await read({ observe })

    expect(observe).toHaveBeenCalledTimes(3 * 5)
    expect(observe).toHaveBeenCalledWith(7, {
      queue: "notifications",
      state: "waiting",
    })
    expect(observe).toHaveBeenCalledWith(0, { queue: "sync", state: "active" })
  })

  it("breaks no other metric when Redis does not answer", async () => {
    getJobCounts.mockRejectedValue(new Error("connection lost"))

    await expect(read({ observe })).resolves.toBeUndefined()
  })
})
