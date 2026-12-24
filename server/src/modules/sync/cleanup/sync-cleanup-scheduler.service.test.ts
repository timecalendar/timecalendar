import type { ModuleRef } from "@nestjs/core"

const start = async (cron: string, isTest = false) => {
  jest.resetModules()
  jest.doMock("config/constants", () => ({
    ...jest.requireActual<object>("config/constants"),
    SYNC_CLEANUP_CRON: cron,
  }))
  jest.doMock("modules/shared/helpers/check-environment", () => ({
    ...jest.requireActual<object>("modules/shared/helpers/check-environment"),
    isTestEnv: () => isTest,
  }))
  const { SyncCleanupSchedulerService } =
    await import("modules/sync/cleanup/sync-cleanup-scheduler.service")
  const removeJobScheduler = jest.fn().mockResolvedValue(true)
  const moduleRef = { get: () => ({ removeJobScheduler }) }
  await new SyncCleanupSchedulerService(
    moduleRef as unknown as ModuleRef,
  ).onApplicationBootstrap()
  return removeJobScheduler
}

describe("the schedule of the cleanup", () => {
  it("is removed at start when SYNC_CLEANUP_CRON is absent", async () => {
    expect(await start("")).toHaveBeenCalledWith("sync_cleanup")
  })

  it("stays when SYNC_CLEANUP_CRON is set", async () => {
    expect(await start("0 4 * * *")).not.toHaveBeenCalled()
  })

  it("needs no Redis in a test", async () => {
    expect(await start("", true)).not.toHaveBeenCalled()
  })
})
