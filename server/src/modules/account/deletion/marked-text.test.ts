import { Logger } from "@nestjs/common"
import * as constants from "config/constants"
import { addDays } from "date-fns"
import { AccountDeletionJob } from "modules/account/deletion/jobs/deletion.jobs"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

const MARK = "marked-text-7f3a"

describe("a marked text, after a deletion", () => {
  const test = new DeletionApp()
  const { outside } = test
  const output: unknown[] = []

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    await setAccountSwitches()
    jest.replaceProperty(constants, "ACCOUNT_DELETION_CRON", "*/5 * * * *")
    for (const level of ["log", "warn", "error", "debug", "verbose"] as const)
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...line) => void output.push(line))
    for (const level of ["log", "warn", "error"] as const)
      jest
        .spyOn(console, level)
        .mockImplementation((...line) => void output.push(line))
  })
  afterEach(() => jest.restoreAllMocks())

  it("is in no table, log, job, error or record", async () => {
    const login = outside.addLogin({ email: `${MARK}@example.test` }).id
    const account = await test.addAccount(login, {}, MARK)
    // The search does find it before.
    expect(await test.tablesWith(MARK)).toEqual([
      "account_calendar",
      "sync_accepted",
      "sync_record",
    ])
    expect(await test.tablesWith(account)).toEqual([
      "account",
      "account_calendar",
      "sync_accepted",
      "sync_record",
    ])

    // Everything outside fails first, so every error is written too.
    outside.down.add("login").add("apple").add("storage")
    const token = test.sign(login, "second")
    const answer = await test.send("delete", "/v1/account", login, {
      account,
      appleConfirmation: token,
    })
    expect(answer.status).toBe(200)
    const failure = await test.app
      .get(AccountDeletionJob)
      .process()
      .catch((error: Error) => error)
    expect(failure).toBeInstanceOf(Error)

    expect(await test.tablesWith(MARK)).toEqual([])
    expect(await test.tablesWith(account)).toEqual(["closed_account"])
    expect(await test.tablesWith(login)).toEqual(["closed_account"])

    outside.down.clear()
    const service = test.app.get(AccountDeletionService)
    await service.finishAll()
    await service.finishAll(addDays(new Date(), 2))
    expect(await test.tablesWith(login)).toEqual([])

    expect(output.length).toBeGreaterThan(1)
    const said = [
      ...output,
      test.queued,
      answer.body,
      (failure as Error).stack,
    ].map((part) => JSON.stringify(part))
    for (const secret of [MARK, login, account, token])
      expect(said.join("\n")).not.toContain(secret)
    // The record holds the random id, and nothing of the person.
    expect([...outside.records.values()].join()).not.toContain(login)
  })

  it("is not in the error of a job when the database fails", async () => {
    const service = test.app.get(AccountDeletionService)
    jest
      .spyOn(service, "finishAll")
      .mockRejectedValue(new Error(`parameters: ${MARK}`))
    const failure = await test.app
      .get(AccountDeletionJob)
      .process()
      .catch((error: Error) => error)
    expect((failure as Error).stack).not.toContain(MARK)
  })
})
