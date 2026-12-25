import { randomUUID } from "node:crypto"
import { subDays } from "date-fns"
import { DeletionRecords } from "modules/account/deletion/outside/deletion-records"
import { AccountDeletionRepository } from "modules/account/deletion/repositories/account-deletion.repository"
import { AccountDeletionService } from "modules/account/deletion/services/account-deletion.service"
import request from "supertest"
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

    // One deletion, counted once, though the account has another id.
    expect(await replay(false)).toEqual({
      records: 1,
      missed: 1,
      accounts: 1,
      foundByPerson: 1,
      withoutPerson: 0,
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
    expect(await replay(false)).toMatchObject({ accounts: 0, missed: 0 })
  })

  it("finds an older account by the last deletion of the person, in any order of the ids", async () => {
    await remove()
    const [[, text]] = outside.records
    const record = JSON.parse(text)
    outside.records.clear()
    // The storage lists them by id, so the older deletion comes last.
    for (const [digit, daysAgo] of [
      ["1", 1],
      ["f", 20],
    ] as const) {
      const id = `${digit.repeat(8)}-0000-4000-8000-000000000000`
      outside.records.set(
        `test/deletions/${id}.json`,
        JSON.stringify({
          ...record,
          account: id,
          closedAt: subDays(new Date(), daysAgo).toISOString(),
        }),
      )
    }
    // Started 9 days ago, between the two deletions.
    await restore()

    expect(await replay(true)).toMatchObject({ accounts: 1, foundByPerson: 1 })
    expect(await test.accounts()).toEqual([])
  })

  it("answers a device that names the account of the record, after it deleted an older one", async () => {
    await remove()
    await restore()
    await replay(true)

    // The record holds no login, so the server cannot say that it was theirs.
    const sent = { account, appleConfirmation: null }
    const answer = await test.send("delete", "/v1/account", alice, sent)
    expect(answer.status).toBe(409)
    expect(answer.body.code).toBe("OTHER_ACCOUNT")

    // Its session ends with the login. It then asks without one.
    await test.app.get(AccountDeletionService).finishAll()
    expect(outside.logins.has(alice)).toBe(false)
    const { body } = await request(test.app.getHttpServer())
      .get(`/v1/closed-accounts/${account}`)
      .expect(200)
    expect(body).toEqual({ closed: true })
  })

  it("counts an account found by its id apart from those found by the person", async () => {
    await remove()
    await restore(account)
    expect(await replay(false)).toEqual({
      records: 1,
      missed: 1,
      accounts: 1,
      foundByPerson: 0,
      withoutPerson: 0,
    })
  })

  it.each([
    ["without a person", null, 1],
    ["made with another key", "0".repeat(64), 0],
  ])(
    "cannot find an older account from a record %s",
    async (_what, person, withoutPerson) => {
      await remove()
      const [[name, record]] = outside.records
      outside.records.set(
        name,
        JSON.stringify({ ...JSON.parse(record), person }),
      )
      await restore()

      const counts = {
        records: 1,
        accounts: 0,
        foundByPerson: 0,
        withoutPerson,
      }
      expect(await replay(true)).toEqual({ ...counts, missed: 1 })
      // The account stays open. Of the two, only the first still shows it.
      expect(await test.accounts()).toHaveLength(1)
      expect(await replay(false)).toEqual({ ...counts, missed: 0 })
    },
  )

  it("keeps an account the same person started after the deletion", async () => {
    await remove()
    await test.db.query(`DELETE FROM "closed_account"`)
    const later = await test.addAccount(alice)

    expect(await replay(true)).toEqual({
      records: 1,
      missed: 1,
      accounts: 0,
      foundByPerson: 0,
      withoutPerson: 0,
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
