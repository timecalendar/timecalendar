import { SyncRepository } from "modules/sync/repositories/sync.repository"
import type { DataSource, EntityManager, QueryRunner } from "typeorm"

describe("SyncRepository.inReadOnlyTransaction", () => {
  const createMockRunner = () => {
    const manager = { name: "mock-manager" } as unknown as EntityManager
    const runner = {
      manager,
      connect: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
      query: jest.fn<Promise<unknown>, [string]>().mockResolvedValue(undefined),
      release: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
    }
    const dataSource = {
      createQueryRunner: jest
        .fn<QueryRunner, []>()
        .mockReturnValue(runner as unknown as QueryRunner),
    } as unknown as DataSource

    return {
      runner,
      manager,
      repository: new SyncRepository(dataSource),
    }
  }

  it("connects, runs inside REPEATABLE READ READ ONLY, commits, and releases", async () => {
    const { runner, manager, repository } = createMockRunner()

    const result = await repository.inReadOnlyTransaction(async (em) => {
      expect(em).toBe(manager)
      return "ok"
    })

    expect(result).toBe("ok")
    expect(runner.connect).toHaveBeenCalledTimes(1)
    expect(runner.query.mock.calls).toEqual([
      ["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"],
      ["COMMIT"],
    ])
    expect(runner.release).toHaveBeenCalledTimes(1)
  })

  it("releases the runner when connect() fails without issuing ROLLBACK", async () => {
    const { runner, repository } = createMockRunner()
    runner.connect.mockRejectedValueOnce(new Error("pool exhausted"))

    await expect(
      repository.inReadOnlyTransaction(async () => "never"),
    ).rejects.toThrow("pool exhausted")

    expect(runner.query).not.toHaveBeenCalled()
    expect(runner.release).toHaveBeenCalledTimes(1)
  })

  it("releases the connection when BEGIN fails without issuing ROLLBACK", async () => {
    const { runner, repository } = createMockRunner()
    runner.query.mockRejectedValueOnce(new Error("begin cancelled"))

    await expect(
      repository.inReadOnlyTransaction(async () => "never"),
    ).rejects.toThrow("begin cancelled")

    expect(runner.connect).toHaveBeenCalledTimes(1)
    expect(runner.query.mock.calls).toEqual([
      ["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"],
    ])
    expect(runner.release).toHaveBeenCalledTimes(1)
  })

  it("rolls back and releases the connection when the read callback fails", async () => {
    const { runner, repository } = createMockRunner()

    await expect(
      repository.inReadOnlyTransaction(async () => {
        throw new Error("read query failed")
      }),
    ).rejects.toThrow("read query failed")

    expect(runner.query.mock.calls).toEqual([
      ["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"],
      ["ROLLBACK"],
    ])
    expect(runner.release).toHaveBeenCalledTimes(1)
  })

  it("rolls back and releases the connection when COMMIT fails", async () => {
    const { runner, repository } = createMockRunner()
    runner.query
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockRejectedValueOnce(new Error("commit failed")) // COMMIT
      .mockResolvedValueOnce(undefined) // ROLLBACK

    await expect(
      repository.inReadOnlyTransaction(async () => "ok"),
    ).rejects.toThrow("commit failed")

    expect(runner.query.mock.calls).toEqual([
      ["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"],
      ["COMMIT"],
      ["ROLLBACK"],
    ])
    expect(runner.release).toHaveBeenCalledTimes(1)
  })

  it("propagates the original error and still releases when ROLLBACK also fails", async () => {
    const { runner, repository } = createMockRunner()
    runner.query
      .mockResolvedValueOnce(undefined) // BEGIN
      .mockRejectedValueOnce(new Error("rollback broken")) // ROLLBACK

    await expect(
      repository.inReadOnlyTransaction(async () => {
        throw new Error("original read failure")
      }),
    ).rejects.toThrow("original read failure")

    expect(runner.query.mock.calls).toEqual([
      ["BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"],
      ["ROLLBACK"],
    ])
    expect(runner.release).toHaveBeenCalledTimes(1)
  })
})
