import { randomUUID } from "node:crypto"
import { SharedQueueModule } from "@lyrolab/nest-shared/queue"
import { BullModule } from "@nestjs/bullmq"
import { Logger } from "@nestjs/common"
import { Test, type TestingModule } from "@nestjs/testing"
import { Queue, QueueEvents } from "bullmq"
import * as constants from "config/constants"
import { DEFAULT_QUEUE } from "config/queues"
import {
  ACCOUNT_DELETION_JOB,
  UNUSED_ACCOUNTS_JOB,
  UNUSED_LOGINS_JOB,
} from "modules/account/deletion/deletion.constants"
import {
  AccountDeletionJob,
  UnusedAccountsJob,
  UnusedLoginsJob,
} from "modules/account/deletion/jobs/deletion.jobs"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import { UnusedLoginsService } from "modules/account/deletion/services/unused-logins.service"
import { DATA_RETENTION_JOB } from "modules/data-retention/data-retention.constants"
import { DataRetentionJob } from "modules/data-retention/jobs/data-retention.job"
import { DataRetentionService } from "modules/data-retention/services/data-retention.service"
import { SYNC_CLEANUP_JOB } from "modules/sync/cleanup/sync-cleanup.constants"
import { SyncCleanupJob } from "modules/sync/cleanup/sync-cleanup.job"
import { SyncCleanupService } from "modules/sync/cleanup/sync-cleanup.service"

const JOBS = [
  [ACCOUNT_DELETION_JOB, "ACCOUNT_DELETION_CRON"],
  [UNUSED_ACCOUNTS_JOB, "UNUSED_ACCOUNTS_CRON"],
  [UNUSED_LOGINS_JOB, "UNUSED_LOGINS_CRON"],
  [SYNC_CLEANUP_JOB, "SYNC_CLEANUP_CRON"],
  [DATA_RETENTION_JOB, "DATA_RETENTION_CRON"],
] as const

/** The real queue and worker, in Redis, with keys of its own. */
describe("a job that erases, waiting in Redis when the server starts", () => {
  const connection = { url: constants.REDIS_URL }
  const prefix = `test-${randomUUID()}`
  const queue = new Queue(DEFAULT_QUEUE, { connection, prefix })
  const events = new QueueEvents(DEFAULT_QUEUE, { connection, prefix })
  const ran: string[] = []
  const does = (name: string) => () => {
    ran.push(name)
    return Promise.resolve()
  }
  let server: TestingModule | undefined

  beforeEach(() => {
    ran.length = 0
    jest.spyOn(Logger.prototype, "warn").mockImplementation()
  })
  afterEach(async () => {
    await server?.close()
    jest.restoreAllMocks()
  })
  afterAll(async () => {
    await queue.obliterate({ force: true })
    await Promise.all([queue.close(), events.close()])
  })

  /** Queues every job, then starts a server, whose worker finds them. */
  const startWithWaitingJobs = async () => {
    const waiting = await Promise.all(JOBS.map(([name]) => queue.add(name, {})))
    server = await Test.createTestingModule({
      imports: [
        BullModule.forRoot({ connection, prefix }),
        SharedQueueModule.forRoot(),
      ],
      providers: [
        AccountDeletionJob,
        UnusedAccountsJob,
        UnusedLoginsJob,
        SyncCleanupJob,
        DataRetentionJob,
        {
          provide: AccountDeletionService,
          useValue: { finishAll: does(ACCOUNT_DELETION_JOB) },
        },
        {
          provide: UnusedAccountsService,
          useValue: { run: does(UNUSED_ACCOUNTS_JOB) },
        },
        {
          provide: UnusedLoginsService,
          useValue: { run: does(UNUSED_LOGINS_JOB) },
        },
        {
          provide: SyncCleanupService,
          useValue: { run: does(SYNC_CLEANUP_JOB) },
        },
        {
          provide: DataRetentionService,
          useValue: { runAll: does(DATA_RETENTION_JOB) },
        },
      ],
    }).compile()
    await server.init()
    await Promise.all(waiting.map((job) => job.waitUntilFinished(events, 9000)))
  }

  it("erases nothing while its cron is empty", async () => {
    for (const [, cron] of JOBS) jest.replaceProperty(constants, cron, "")
    await startWithWaitingJobs()
    expect(ran).toEqual([])
    expect(Logger.prototype.warn).toHaveBeenCalledTimes(JOBS.length)
  })

  it("works while it has one", async () => {
    for (const [, cron] of JOBS)
      jest.replaceProperty(constants, cron, "0 4 * * *")
    await startWithWaitingJobs()
    expect(ran.sort()).toEqual(JOBS.map(([name]) => name).sort())
  })
})
