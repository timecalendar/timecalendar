import { addDays, subDays, subMonths } from "date-fns"
import { UnusedAccountsService } from "modules/account/deletion/services/unused-accounts.service"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { SupportApp } from "test-utils/support/support-app"

const NOW = new Date()

describe("forgetting the dates of unused accounts", () => {
  const test = new SupportApp()

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
  })

  /** Nobody can be written to, and the 30 days started 29 days ago. */
  const addStarted = async () => {
    const { id } = test.outside.addLogin()
    await test.addAccount(id, {
      lastUsedAt: subMonths(NOW, 30),
      unusedWarningSentAt: subDays(NOW, 29),
    })
    return id
  }
  const dates = async () =>
    (await test.accounts()).map(
      ({ unusedWarningSentAt }) => unusedWarningSentAt,
    )
  /** What the command asks to type back. */
  const announce = async () => {
    const { output } = await test.run(["forget-warnings"])
    return /--confirm "(.*)"/.exec(output)![1]
  }

  it("counts first and changes nothing, then forgets them all", async () => {
    await addStarted()
    await addStarted()
    await test.addAccount(test.outside.addLogin().id)
    const before = await test.accounts()

    const first = await test.run(["forget-warnings"])
    expect(first.code).toBe(0)
    expect(first.output).toContain("Database: ")
    expect(first.output).toContain(
      "Unused accounts whose last 30 days started: 2",
    )
    expect(first.output).toContain(
      "Empty UNUSED_ACCOUNTS_CRON and UNUSED_LOGINS_CRON first",
    )
    expect(first.output).toContain("Nothing was changed")
    expect(await test.accounts()).toEqual(before)

    const done = await test.run([
      "forget-warnings",
      "--confirm",
      await announce(),
    ])
    expect(done).toEqual({ code: 0, output: "Dates forgotten: 2" })
    expect(await test.accounts()).toEqual(
      before.map((account) =>
        Object.assign({}, account, { unusedWarningSentAt: null }),
      ),
    )

    const again = await test.run(["forget-warnings"])
    expect(again.output).toContain("There is nothing to forget.")
    expect(again.output).not.toContain("--confirm")
  })

  it("refuses another sentence, or one with another number", async () => {
    await addStarted()
    const sentence = await announce()
    await addStarted()
    for (const typed of ["", "yes", "2", sentence, `${sentence} `]) {
      const { code, output } = await test.run([
        "forget-warnings",
        "--confirm",
        typed,
      ])
      expect({ typed, code }).toEqual({ typed, code: 1 })
      expect(output).toContain("Nothing was changed")
    }
    for (const date of await dates()) expect(date).toEqual(subDays(NOW, 29))
  })

  it("gives everybody 30 new days, with an email when the login is back", async () => {
    const id = await addStarted()
    await test.addAccount(test.outside.addLogin().id)
    await test.run(["forget-warnings", "--confirm", await announce()])
    const job = test.app.get(UnusedAccountsService)

    // Without the command, the account ends here.
    await job.run(() => addDays(NOW, 1))
    expect(await test.accounts()).toHaveLength(2)
    expect(test.outside.mails).toMatchObject([{ to: `${id}@example.test` }])
    await job.run(() => addDays(NOW, 30))
    expect(await test.accounts()).toHaveLength(2)
    await job.run(() => addDays(NOW, 31))
    expect(await test.accounts()).toHaveLength(1)
  })
})
