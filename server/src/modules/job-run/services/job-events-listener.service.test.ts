import { WorkerHost } from "@nestjs/bullmq"
import type { DiscoveryService } from "@nestjs/core"
import { EventEmitter } from "node:events"
import type { Job } from "bullmq"
import { JobEventsListenerService } from "modules/job-run/services/job-events-listener.service"

type ServiceInternals = {
  logger: { log: jest.Mock; error: jest.Mock }
  completedCounter: { add: jest.Mock }
  failedCounter: { add: jest.Mock }
  durationHistogram: { record: jest.Mock }
}

class Processor extends WorkerHost {
  constructor(private readonly fake: EventEmitter) {
    super()
  }
  get worker() {
    return this.fake as never
  }
  process() {
    return Promise.resolve()
  }
}

const buildJob = (overrides: Partial<Job> = {}) =>
  ({
    id: "some-id",
    name: "sync_calendar",
    processedOn: 1_000,
    finishedOn: 3_500,
    ...overrides,
  }) as Job

describe("JobEventsListenerService", () => {
  const labels = { queue: "sync", job: "sync_calendar" }
  let worker: EventEmitter
  let internals: ServiceInternals

  beforeEach(() => {
    worker = Object.assign(new EventEmitter(), { name: "sync" })
    const service = new JobEventsListenerService({
      getProviders: () => [
        { instance: undefined },
        { instance: {} },
        { instance: new Processor(worker) },
      ],
    } as unknown as DiscoveryService)
    internals = service as unknown as ServiceInternals
    internals.logger = { log: jest.fn(), error: jest.fn() }
    internals.completedCounter = { add: jest.fn() }
    internals.failedCounter = { add: jest.fn() }
    internals.durationHistogram = { record: jest.fn() }
    service.onApplicationBootstrap()
  })

  it("counts and times a job by its name, without a line in the logs", () => {
    worker.emit("completed", buildJob())

    expect(internals.completedCounter.add.mock.calls).toEqual([[1, labels]])
    expect(internals.durationHistogram.record.mock.calls).toEqual([
      [2.5, labels],
    ])
    expect(internals.logger.log).not.toHaveBeenCalled()
  })

  it("also logs a cron run", () => {
    worker.emit(
      "completed",
      buildJob({ name: "notify_fanout", repeatJobKey: "notify_fanout" }),
    )

    expect(internals.logger.log).toHaveBeenCalledWith(
      "Job notify_fanout (queue sync) completed in 2.5s",
    )
  })

  it("counts and logs a job that failed for good", () => {
    worker.emit("failed", buildJob(), new Error("iCal timeout"))

    expect(internals.failedCounter.add.mock.calls).toEqual([[1, labels]])
    expect(internals.durationHistogram.record).toHaveBeenCalledWith(2.5, labels)
    expect(internals.logger.error).toHaveBeenCalledWith(
      "Job sync_calendar (queue sync, id some-id) failed: iCal timeout",
    )
  })

  it("does not count a try that BullMQ will repeat", () => {
    worker.emit(
      "failed",
      buildJob({ finishedOn: undefined }),
      new Error("iCal timeout"),
    )

    expect(internals.failedCounter.add).not.toHaveBeenCalled()
    expect(internals.logger.error).not.toHaveBeenCalled()
  })

  it("counts a job that its worker lost", () => {
    worker.emit("failed", undefined, new Error("job stalled"))

    expect(internals.failedCounter.add).toHaveBeenCalledWith(1, {
      queue: "sync",
      job: "unknown",
    })
    expect(internals.durationHistogram.record).not.toHaveBeenCalled()
  })
})
