import { randomUUID } from "node:crypto"
import { Logger } from "@nestjs/common"
import type { Account } from "modules/account/models/account.entity"
import type { SyncAnswer } from "modules/sync/models/sync-message.model"
import { SyncService } from "modules/sync/engine/sync.service"
import { runSupport } from "modules/support/run-support"
import { DeletionApp } from "test-utils/account/deletion-app"
import { requireClientCore } from "test-utils/client-core"
import type { DataSource } from "typeorm"

export interface SupportRun {
  code: number
  /** What it printed, and what the server wrote in its log meanwhile. */
  output: string
}

/** Runs the commands of support beside an application that students use. */
export class SupportApp extends DeletionApp {
  /** A command, with this text on its standard input. */
  async run(
    argv: string[],
    input = "",
    dataSource: DataSource = this.db,
  ): Promise<SupportRun> {
    const lines: unknown[] = []
    const spies = [
      ...(["log", "warn", "error", "debug", "verbose"] as const).map((level) =>
        jest
          .spyOn(Logger.prototype, level)
          .mockImplementation((...line) => void lines.push(...line)),
      ),
      ...(["log", "warn", "error"] as const).map((level) =>
        jest
          .spyOn(console, level)
          .mockImplementation((...line) => void lines.push(...line)),
      ),
    ]
    try {
      const code = await runSupport(argv, {
        connect: () => Promise.resolve(dataSource),
        settings: this.outside.settings,
        print: (line) => lines.push(line),
        readInput: () => Promise.resolve(input),
      })
      return { code, output: lines.map(String).join("\n") }
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  }

  /** The command, confirmed as it asks. */
  change(command: string, account: string, ...more: string[]) {
    const id = ["--account", account, "--confirm", account]
    return this.run([command, ...id, ...more])
  }

  /** A student with a login and an account, empty. */
  async addStudent(row: Partial<Account> = {}) {
    const subject = this.outside.addLogin().id
    const [{ id }]: { id: string }[] = await this.db.query(
      `INSERT INTO "account" ("id", "issuer", "subject", "createdAt")
       VALUES ($1, $2, $3, $4) RETURNING "id"`,
      [
        row.id ?? randomUUID(),
        this.issuer,
        subject,
        row.createdAt ?? new Date(),
      ],
    )
    return { id, subject }
  }

  /** One request of a device of this student, at this moment. */
  async sync(
    { id, subject }: { id: string; subject: string },
    changes: unknown[] = [],
    { position = 0, now = new Date() } = {},
  ): Promise<SyncAnswer> {
    const [{ epoch }] = await this.db.query(
      `SELECT "epoch" FROM "account" WHERE "id" = $1`,
      [id],
    )
    return this.app.get(SyncService).sync(
      this.personOf(subject),
      {
        account: id,
        epoch,
        position,
        sentAt: now.toISOString(),
        format: 1,
        changes,
      },
      now,
    )
  }

  personOf(subject: string) {
    return { issuer: this.issuer, subject }
  }
}

interface LocalRecord {
  kind: string
  record: string
  fields: Record<string, unknown>
}
interface Storage {
  read: (records: "all") => Promise<{
    revision: unknown
    records: LocalRecord[]
    queue: unknown[]
    memory: { epoch: string; position: number } | null
  }>
  apply: (operations: unknown[], revision: unknown) => Promise<string>
  save: (edit: unknown) => Promise<unknown>
}
interface Client {
  start: () => Promise<void>
  syncNow: () => Promise<{ state: { status: string } }>
}

/** A device with the engine of the apps, that talks to this server. */
export const createRealDevice = async (
  app: SupportApp,
  { id, subject }: { id: string; subject: string },
) => {
  const { createMemoryStorage } = requireClientCore<{
    createMemoryStorage: (options: object) => Storage
  }>("src/sync/testing/index.ts")
  const { createSyncClient, queueEdit } = requireClientCore<{
    createSyncClient: (options: object) => Client
    queueEdit: unknown
  }>("src/sync/engine/index.ts")
  const { compare } = requireClientCore<{ compare: unknown }>(
    "src/sync/comparison/index.ts",
  )
  const server = "https://api.example.test"
  const storage = createMemoryStorage({
    keeps: "device",
    queueEdit,
    newId: randomUUID,
    now: () => new Date().toISOString(),
  })
  const [{ epoch }] = await app.db.query(
    `SELECT "epoch" FROM "account" WHERE "id" = $1`,
    [id],
  )
  const memory = {
    status: "on",
    account: id,
    server,
    epoch,
    position: 0,
    restores: [],
    format: 1,
    lastSyncAt: null,
    stopped: null,
    lastError: null,
    countDifference: null,
  }
  const { revision } = await storage.read("all")
  await storage.apply([{ do: "remember", memory }], revision)
  /** What the server answered, the oldest first. */
  const answers: SyncAnswer[] = []
  const none = () => Promise.resolve({ status: "none", isOffline: true })
  const client = createSyncClient({
    storage,
    server,
    compare,
    whenDeleted: "keepData",
    format: 1,
    platform: { now: Date.now, newId: randomUUID, random: () => 0.5 },
    network: {
      sync: async (body: unknown) => {
        const answer = await app.app
          .get(SyncService)
          // As over the network: what is undefined does not arrive.
          .sync(app.personOf(subject), JSON.parse(JSON.stringify(body)))
        const sent = JSON.parse(JSON.stringify(answer)) as SyncAnswer
        answers.push(sent)
        return { status: "ok", answer: sent }
      },
      readAccount: none,
      startAccount: none,
      matchCalendars: () =>
        Promise.resolve({ status: "ok", answer: { matches: [] } }),
    },
  })
  await client.start()
  return {
    answers,
    save: storage.save,
    read: () => storage.read("all"),
    sync: async () => (await client.syncNow()).state.status,
  }
}
