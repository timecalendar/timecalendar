import { randomUUID } from "node:crypto"
import { subDays } from "date-fns"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"
import { replayDeletions } from "./replay-deletions"

describe("replayDeletions", () => {
  const test = new DeletionApp()
  const { outside } = test
  let alice: string
  let account: string

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
    alice = outside.addLogin().id
    account = await test.addAccount(alice)
  })

  const replay = (apply: boolean) =>
    replayDeletions(
      test.app.get(AccountDeletionRepository),
      test.app.get(DeletionRecords),
      { apply },
    )
  const remove = async () => {
    await test
      .send("delete", "/v1/account", alice, {
        account,
        appleConfirmation: null,
      })
      .expect(200)
  }
  /** The database of before the deletion, with the account in it again. */
  const restore = async (id: string = randomUUID()) => {
    await test.db.query(`DELETE FROM "closed_account"`)
    await test.addAccount(alice, { id, createdAt: subDays(new Date(), 9) })
  }

  it("counts, and changes nothing without --apply", async () => {
    const bob = await test.addAccount(outside.addLogin().id)
    await remove()
    await restore()

    expect(await replay(false)).toEqual({
      records: 1,
      accounts: 1,
      remembered: 1,
    })
    expect(await test.accounts()).toHaveLength(2)
    expect(await test.closed()).toEqual([])

    await replay(true)
    expect(await test.accounts()).toMatchObject([{ id: bob }])
  })

  it.each([
    ["the id of the account", () => account],
    ["the person, when the id is another one", () => undefined],
  ])("deletes by %s, then the job erases the login", async (_what, id) => {
    await remove()
    const [{ closedAt }] = await test.closed()
    await restore(id())

    await replay(true)

    expect(await test.accounts()).toEqual([])
    expect(await test.closed()).toContainEqual(
      expect.objectContaining({ subject: alice, closedAt }),
    )
    await test.app.get(AccountDeletionService).finishAll()
    expect(outside.logins.has(alice)).toBe(false)
    expect(await replay(false)).toMatchObject({ accounts: 0, remembered: 0 })
  })

  it("keeps an account the same person started after the deletion", async () => {
    await remove()
    await test.db.query(`DELETE FROM "closed_account"`)
    const later = await test.addAccount(alice)

    expect(await replay(true)).toEqual({
      records: 1,
      accounts: 0,
      remembered: 1,
    })
    expect(await test.accounts()).toMatchObject([{ id: later }])
    expect(await test.closed()).toMatchObject([
      { id: account, issuer: null, loginErasedAt: expect.any(Date) },
    ])
  })

  it("changes nothing when one record cannot be read", async () => {
    await remove()
    await restore()
    outside.records.set("test/deletions/broken.json", "{}")

    await expect(replay(true)).rejects.toThrow("cannot be read")
    expect(await test.accounts()).toHaveLength(1)
  })
})
