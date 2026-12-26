import crypto from "node:crypto"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { RETENTION_DELETED_ITEM_TEXTS_DAYS } from "config/constants"
import { subDays } from "date-fns"
import { AccountModule } from "modules/account/account.module"
import { getPerson } from "modules/account/person"
import { startNewEpochs } from "modules/support/new-epoch"
import { sizeOf } from "modules/sync/engine/sync-item"
import { SyncPage } from "modules/sync/engine/sync-page"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SyncCleanupRepository } from "modules/sync/repositories/sync-cleanup.repository"
import { SyncModule } from "modules/sync/sync.module"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionOutside } from "test-utils/account/deletion-outside"
import { noRateLimit } from "test-utils/account/no-rate-limit"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import type { StoredCalendar } from "test-utils/sync/sync-examples"
import { readState, writeCalendars } from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

/** The connections to Postgres. */
type Pool = {
  on(
    event: "connect",
    listener: (client: { query: (sql: string) => void }) => void,
  ): void
}

/** Bytes of one restore in an answer. A page has room for them beside its items. */
const RESTORE = 90

/** The ids of the server are counted, so that a script always runs the same. */
const idOf = (space: number, n: number | string) =>
  `1${String(space).padStart(7, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`

/** Bytes that a page grows by, less than one item. */
const STEP = 100
/** An item with the longest text of a script fits in fewer. */
const MOST_STEPS = 200

const isEmptyPage = ({ more, results, records }: Page) =>
  more === true && results?.length === 0 && records?.length === 0

const { liveRecords } = SYNC_LIMITS

/**
 * A change that is alone in a page always has room there for its own item, or for the
 * two of a merge: only a deletion of many items is larger than the real 1 MB. So the
 * tiny page of a script grows here too, by the bytes that miss and not one more: the
 * other items of a deletion still come later.
 */
function growForOneChange(): void {
  const addWhatFits: SyncPage["addWhatFits"] = Reflect.get(
    SyncPage.prototype,
    "addWhatFits",
  )
  jest.spyOn(SyncPage.prototype, "addWhatFits").mockImplementation(function (
    this: SyncPage,
    items,
    result,
  ) {
    const inOrder = [...items].sort((a, b) => a.version - b.version)
    const needed = result.status === "merged" ? inOrder : inOrder.slice(0, 1)
    const sizeOfResult = sizeOf(result) + 1
    SYNC_LIMITS.messageBytes -= sizeOfResult
    for (const item of needed)
      while (!this.tryAdd(item)) SYNC_LIMITS.messageBytes += 1
    SYNC_LIMITS.messageBytes += sizeOfResult
    return Reflect.apply(addWhatFits, this, [items, result])
  })
}

/** Only `Date` is the one of the world. */
const REAL_TIMERS = [
  "hrtime",
  "nextTick",
  "performance",
  "queueMicrotask",
  "setImmediate",
  "clearImmediate",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
] as const

/** What a restore brings back, of the tables that the scripts fill. */
const RESTORED = [
  "calendar",
  "calendar_refresh",
  "account",
  "sync_record",
  "sync_accepted",
  "account_calendar",
]

type Call = { name: string; now: number; given: unknown[] }
type Answer = { answer: unknown } | { error: string }
type Page = { more?: boolean; results?: object[]; records?: object[] }

/**
 * The server of the simulator (`SimulatedServer` in client-core), made of the
 * real one: its routes over HTTP, with signed tokens, on Postgres. Only the time
 * and the random ids are given. A person is the number of an account there, and
 * the subject of a token here.
 */
export class RealServer {
  private readonly tokens = new TestAccountTokens()
  /** The login server that a deletion erases a person from. */
  private readonly outside = new DeletionOutside()
  private app: NestExpressApplication
  private address: string
  private db: DataSource
  private ids = 0
  private pageSize = 0
  private restores = 0
  /** The text of the rows of each table. */
  private backups: { table: string; rows: string }[][] = []

  async start(): Promise<void> {
    jest.spyOn(crypto, "randomUUID").mockImplementation(() => {
      this.ids += 1
      return idOf(1, this.ids) as crypto.UUID
    })
    growForOneChange()
    await this.outside.start()
    this.app = await createTestApp(
      { imports: [AccountModule, SyncModule] },
      { overrides: [this.tokens.override, this.outside.override, noRateLimit] },
    )
    await this.app.listen(0, "127.0.0.1")
    // Node closes a connection after 5 idle seconds, also when a request has just
    // left on it. On a busy machine, a script then failed for no reason.
    this.app.getHttpServer().keepAliveTimeout = 0
    this.address = await this.app.getUrl()
    this.db = this.app.get(DataSource)
    // Nothing here has to survive a power cut, and the disk is slow.
    const { master } = this.db.driver as unknown as { master: Pool }
    master.on("connect", (client) =>
      client.query("SET synchronous_commit TO off"),
    )
    await this.db.query(
      `CREATE SEQUENCE "counted_ids";
       CREATE FUNCTION "counted_id"() RETURNS uuid LANGUAGE sql AS $$
         SELECT ('${idOf(2, "").slice(0, 24)}' || lpad(nextval('counted_ids')::text, 12, '0'))::uuid
       $$;
       ALTER TABLE "account" ALTER "id" SET DEFAULT "counted_id"(),
         ALTER "epoch" SET DEFAULT "counted_id"()`,
    )
    // One clock for the whole run, and `call` sets its time. Jest never frees a
    // clock: one for each call filled 4 GB in 38 minutes.
    jest.useFakeTimers({ doNotFake: [...REAL_TIMERS] })
  }

  /** An empty server for the next script. */
  async reset(pageSize: number): Promise<void> {
    this.backups = []
    this.ids = 0
    this.pageSize = pageSize
    this.restores = 0
    SYNC_LIMITS.liveRecords = liveRecords
    await this.db.query(
      `DELETE FROM "account"; DELETE FROM "closed_account";
       DELETE FROM "calendar"; DELETE FROM "feature_flag";
       ALTER SEQUENCE "counted_ids" RESTART`,
    )
    await setAccountSwitches()
  }

  /** What the thread of the scripts asks, at the time of its world. */
  async call({ name, now, given }: Call): Promise<unknown> {
    jest.setSystemTime(now)
    const [first, second] = given
    SYNC_LIMITS.messageBytes = this.pageSize + this.restores * RESTORE
    switch (name) {
      case "reset":
        return this.reset(Number(first))
      case "sync":
      case "startAccount":
      case "matchCalendars":
        return {
          served: await this[name](String(first), second as never),
          accounts: await this.readAll(),
        }
      case "readAccount":
        return { served: await this.readAccount(String(first)) }
      case "deleteAccount":
        await this.deleteAccount(String(first))
        break
      case "addCalendar":
        return this.addCalendar(String(first), second as never)
      case "loseCalendars":
        await this.loseCalendars(String(first))
        break
      case "fill":
        // Every account is full, whatever it holds.
        SYNC_LIMITS.liveRecords = first === true ? 0 : liveRecords
        break
      case "backUp":
        return this.backUp()
      case "restore":
        await this.restore(Number(first))
        break
      case "forgetChanges":
        await this.forgetChanges()
        break
      default:
        throw new Error(`The server does not know ${name}`)
    }
    return { accounts: await this.readAll() }
  }

  // The routes

  /**
   * The pages of a script are tiny, and one long text is larger than some. That
   * page grows until it has something: no item comes near the real limit. It grows
   * in short steps, so that it has room for one item and not for the next one.
   */
  async sync(person: string, request: object): Promise<Answer> {
    await this.eraseDeletedTexts()
    for (let steps = 0; steps < MOST_STEPS; steps += 1) {
      const served = await this.send(person, "POST", "/v1/sync", request)
      if ("error" in served || !isEmptyPage(served.answer as Page))
        return served
      SYNC_LIMITS.messageBytes += STEP
    }
    throw new Error("The server says that there is more, and gives nothing")
  }

  readAccount = (person: string) => this.send(person, "GET", "/v1/account")

  startAccount = (person: string, request: { person: string }) =>
    this.send(person, "POST", "/v1/account", {
      ...request,
      person: this.personOf(request.person),
    })

  matchCalendars = (person: string, request: object) =>
    this.send(person, "POST", "/v1/account/calendar-matches", request)

  /** Does nothing without an account, like the model. */
  private async deleteAccount(person: string): Promise<void> {
    const [account]: { id: string }[] = await this.db.query(
      `SELECT "id" FROM "account" WHERE "subject" = $1`,
      [person],
    )
    if (!account) return
    const answer = await this.send(person, "DELETE", "/v1/account", {
      account: account.id,
      appleConfirmation: null,
    })
    if (!("error" in answer)) return
    if (answer.error !== "ACCOUNT_DELETED")
      throw new Error(`Not deleted: ${answer.error}`)
    // A restore brought it back: `replay-deletions` ends it, not the student.
    await this.db.query(`DELETE FROM "account" WHERE "id" = $1`, [account.id])
  }

  private personOf = (subject: string) =>
    getPerson({ issuer: this.outside.issuer, subject })

  private async send(
    subject: string,
    method: string,
    path: string,
    body?: object,
  ): Promise<Answer> {
    const answer = await fetch(`${this.address}${path}`, {
      method,
      headers: {
        Authorization: this.tokens.header({
          subject,
          claims: { iss: this.outside.issuer },
        }),
        "Content-Type": "application/json",
      },
      ...(body && { body: JSON.stringify(body) }),
    })
    // Never an answer to a student, whatever code it has.
    if (answer.status >= 500)
      throw new Error(
        `${path} answers ${answer.status}: ${await answer.text()}`,
      )
    const content = (await answer.json()) as { code?: string; person?: string }
    if (!answer.ok) {
      if (typeof content.code === "string") return { error: content.code }
      throw new Error(`${path} answers ${JSON.stringify(content)}`)
    }
    if (content.person !== undefined) {
      if (content.person !== this.personOf(subject))
        throw new Error(`${path} names another person`)
      content.person = subject
    }
    return { answer: content }
  }

  // What happens to the server

  addCalendar = (address: string, calendar: StoredCalendar["calendar"]) =>
    writeCalendars(this.db, [
      {
        address,
        customData: null,
        calendar: { ...calendar, schoolId: calendar.schoolId ?? null },
      },
    ])

  loseCalendars = (address: string) =>
    this.db.query(`DELETE FROM "calendar" WHERE "url" = $1`, [address])

  async backUp(): Promise<void> {
    const backup = await Promise.all(
      RESTORED.map(async (table) => {
        const [{ rows }]: { rows: string }[] = await this.db.query(
          `SELECT coalesce(json_agg(one), '[]')::text AS "rows" FROM "${table}" one`,
        )
        return { table, rows }
      }),
    )
    this.backups.push(backup)
  }

  /** 0 for the last one. */
  async restore(back: number): Promise<void> {
    const { length } = this.backups
    const backup = this.backups[length - 1 - (back % length)]
    // The backup holds every table: a calendar imported since is gone (T37).
    await this.db.query(`DELETE FROM "account"; DELETE FROM "calendar"`)
    for (const { table, rows } of backup)
      await this.db.query(
        `INSERT INTO "${table}"
         SELECT * FROM json_populate_recordset(NULL::"${table}", $1)`,
        [rows],
      )
    this.restores += 1
    await startNewEpochs(this.db, `restore ${this.restores}`)
  }

  /** What the daily cleaning does after 30 days. */
  private async eraseDeletedTexts(): Promise<void> {
    const cleanup = this.app.get(SyncCleanupRepository)
    const now = new Date()
    const limit = subDays(now, RETENTION_DELETED_ITEM_TEXTS_DAYS)
    while (true) {
      const account = await cleanup.findAccountToBlank(limit)
      if (account === null) return
      await cleanup.blank(account, limit, now, 100)
    }
  }

  /** What the daily cleaning does after 180 days. */
  forgetChanges = () => this.db.query(`DELETE FROM "sync_accepted"`)

  // What the judge reads

  /** Every account, the first one started first. Its counters are checked. */
  async readAll(): Promise<object[]> {
    const accounts: { id: string; subject: string }[] = await this.db.query(
      `SELECT "id", "subject" FROM "account" ORDER BY "id"`,
    )
    return Promise.all(
      accounts.map(async ({ id, subject }) => ({
        person: subject,
        ...(await readState(this.db, id, new Date())),
        accepted: undefined,
      })),
    )
  }
}
