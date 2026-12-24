import { randomUUID } from "node:crypto"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { QueueService } from "@lyrolab/nest-shared/queue"
import { AccountModule } from "modules/account/account.module"
import type { DeletionSettings } from "modules/account/deletion/deletion-settings"
import type { Account } from "modules/account/models/account.entity"
import type { ClosedAccount } from "modules/account/models/closed-account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { SyncModule } from "modules/sync/sync.module"
import request from "supertest"
import { DeletionOutside } from "test-utils/account/deletion-outside"
import { noRateLimit } from "test-utils/account/no-rate-limit"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

/**
 * An application whose deletions talk to a `DeletionOutside`, for tests. The
 * subject of a student is the id of a login there.
 */
export class DeletionApp {
  /** `countsRequests`: the real limits. A test then takes persons of its own. */
  constructor(private readonly options: { countsRequests?: boolean } = {}) {}

  readonly tokens = new TestAccountTokens()
  readonly outside = new DeletionOutside()
  /** What was given to the queue, which runs nothing here. */
  readonly queued: unknown[][] = []
  app!: NestExpressApplication
  db!: DataSource

  async start(change: Partial<DeletionSettings> = {}): Promise<this> {
    await this.outside.start()
    Object.assign(this.outside.settings, change)
    this.app = await createTestApp(
      { imports: [AccountModule, SyncModule] },
      {
        overrides: [
          this.tokens.override,
          this.outside.override,
          ...(this.options.countsRequests ? [] : [noRateLimit]),
          {
            provide: QueueService,
            useValue: {
              add: (...job: unknown[]) => {
                this.queued.push(job)
                return Promise.resolve()
              },
            },
          },
        ],
      },
    )
    // Else the first of two requests sent together closes the server of both.
    await this.app.listen(0, "127.0.0.1")
    this.db = this.app.get(DataSource)
    return this
  }

  reset(): void {
    this.outside.reset()
    this.queued.length = 0
  }

  get issuer(): string {
    return this.outside.settings.loginAdmin?.issuer ?? TestAccountTokens.ISSUER
  }

  sign(subject: string, sessionId = "session"): string {
    return this.tokens.sign({
      subject,
      sessionId,
      claims: { iss: this.issuer },
    })
  }

  send(
    method: "get" | "post" | "delete",
    path: string,
    subject: string,
    body?: object,
    sessionId?: string,
  ) {
    const agent = request(this.app.getHttpServer())
    return agent[method](path)
      .set("Authorization", `Bearer ${this.sign(subject, sessionId)}`)
      .send(body)
  }

  /** An account with one row in every table of accounts and sync. */
  async addAccount(
    subject: string,
    row: Partial<Account> = {},
    text = "Maths",
  ): Promise<string> {
    const [{ id }] = await this.db.query(
      `INSERT INTO "account" ("id", "issuer", "subject", "createdAt", "lastUsedAt", "unusedWarningSentAt")
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"`,
      [
        row.id ?? randomUUID(),
        this.issuer,
        subject,
        row.createdAt ?? new Date(),
        row.lastUsedAt ?? new Date(),
        row.unusedWarningSentAt ?? null,
      ],
    )
    const calendar = await calendarFactory().create()
    await this.db.query(
      `INSERT INTO "sync_record" ("accountId", "kind", "recordId", "version", "fields")
       VALUES ($1, 'event', $2, 1, $3)`,
      [id, text, { title: text }],
    )
    await this.db.query(
      `INSERT INTO "sync_accepted" ("accountId", "changeId", "result")
       VALUES ($1, $2, '{"status": "ok"}')`,
      [id, text],
    )
    await this.db.query(
      `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
       VALUES ($1, $2, $3, $2)`,
      [id, text, calendar.id],
    )
    return id
  }

  accounts(): Promise<Account[]> {
    return this.db.query(`SELECT * FROM "account" ORDER BY "subject"`)
  }

  closed(): Promise<ClosedAccount[]> {
    return this.db.query(`SELECT * FROM "closed_account" ORDER BY "closedAt"`)
  }

  /** The names of the tables that hold this text, anywhere in a row. */
  async tablesWith(text: string): Promise<string[]> {
    const tables: { name: string }[] = await this.db.query(
      `SELECT quote_ident(table_name) AS "name" FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`,
    )
    const found: string[] = []
    for (const { name } of tables) {
      const [{ exists }] = await this.db.query(
        `SELECT EXISTS (SELECT 1 FROM ${name} t WHERE position($1 IN t::text) > 0) AS "exists"`,
        [text],
      )
      if (exists) found.push(name)
    }
    return found.sort()
  }

  async stop(): Promise<void> {
    await this.outside.stop()
  }
}
