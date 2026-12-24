import { Logger } from "@nestjs/common"

const logger = new Logger("ScheduledJob")

/**
 * For the jobs that erase by a schedule. Without its cron the schedule is gone,
 * but a job that already waits in Redis still reaches the worker, and must
 * erase nothing. Emptying the cron is how a restore keeps such a job still.
 */
export const runWhileScheduled = async (
  job: string,
  cron: string,
  work: () => Promise<unknown>,
): Promise<void> => {
  if (!cron) {
    logger.warn(`${job} was waiting and has no cron any more: nothing is done`)
    return
  }
  await work()
}
