import { Injectable, Logger } from "@nestjs/common"
import { BullExplorer } from "@nestjs/bullmq/dist/bull.explorer"
import { type Job, Worker } from "bullmq"
import { inSeconds } from "config/observability/in-seconds"
import meter from "config/observability/meter"

/**
 * Counts and logs the jobs that the workers of this process end.
 *
 * A wrapping try/catch would hide the error that BullMQ needs to try again, so
 * this listens to the workers. It does not listen to the events of the queue:
 * every pod receives all of them, and each job was counted once per pod.
 *
 * - A cron run is always logged, any other job only when it fails.
 * - A failure counts when no try is left.
 */
@Injectable()
export class JobEventsListenerService {
  private readonly logger = new Logger(JobEventsListenerService.name)

  private readonly completedCounter = meter.createCounter(
    "queue_jobs_completed_total",
    { description: "Number of completed queue jobs" },
  )
  private readonly failedCounter = meter.createCounter(
    "queue_jobs_failed_total",
    { description: "Number of permanently failed queue jobs" },
  )
  private readonly durationHistogram = meter.createHistogram(
    "queue_job_duration_seconds",
    // The fan-outs and the clean-ups work for minutes.
    inSeconds("Duration of the last try of a queue job", [60, 120, 300, 600]),
  )

  private readonly workers: Worker[] = []

  // A worker takes jobs as soon as Nest makes it, before the server is ready. So
  // it is watched from its first instant, and no job of the start is missed.
  constructor() {
    const watch = (worker: Worker) => this.watch(worker)
    BullExplorer.workerClass = class extends Worker {
      constructor(...options: ConstructorParameters<typeof Worker>) {
        super(...options)
        watch(this)
      }
    }
  }

  watch(worker: Worker) {
    this.workers.push(worker)
    worker.on("completed", (job) => this.handleCompleted(worker.name, job))
    worker.on("failed", (job, error) =>
      this.handleFailed(worker.name, job, error),
    )
  }

  /** Takes no new job, and waits for the end of those that run. */
  async stop() {
    await Promise.all(this.workers.map((worker) => worker.close()))
  }

  handleCompleted(queue: string, job: Job) {
    this.completedCounter.add(1, { queue, job: job.name })
    const seconds = this.recordDuration(queue, job)
    if (job.repeatJobKey)
      this.logger.log(
        `Job ${job.name} (queue ${queue}) completed in ${seconds}s`,
      )
  }

  handleFailed(queue: string, job: Job | undefined, error: Error) {
    // BullMQ writes the end only when it will not try again. Without a job, the
    // worker lost it, and nobody will.
    if (job && !job.finishedOn) return

    const name = job?.name ?? "unknown"
    this.failedCounter.add(1, { queue, job: name })
    if (job) this.recordDuration(queue, job)
    this.logger.error(
      `Job ${name} (queue ${queue}, id ${job?.id}) failed: ${error.message}`,
    )
  }

  private recordDuration(
    queue: string,
    { name, processedOn, finishedOn }: Job,
  ) {
    const seconds = ((finishedOn ?? 0) - (processedOn ?? 0)) / 1_000
    if (processedOn && finishedOn)
      this.durationHistogram.record(seconds, { queue, job: name })
    return seconds
  }
}
