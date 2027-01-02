import { type FileHandle, open, rm } from "node:fs/promises"
import {
  LoginAdmin,
  type LoginDetails,
  LoginGone,
} from "modules/account/deletion/outside/login-admin"
import type { Account } from "modules/account/models/account.entity"
import type { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import type { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import type { SyncRecord } from "modules/sync/models/sync-record.entity"
import { supportCodeOf } from "modules/support/support-code"
import {
  findAccount,
  noAccount,
  type SupportCommand,
} from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"
import type { DataSource } from "typeorm"

interface TableCopy {
  copied: readonly string[]
  /** Why each other column stays out of the file. */
  leftOut: Readonly<Record<string, string>>
}

/**
 * Every table that holds data of an account, and every column of it. A test
 * compares this list with the database: a new one has to be decided here.
 */
export const COPIED_TABLES: Readonly<
  Record<
    "account" | "sync_record" | "account_calendar" | "sync_accepted",
    TableCopy
  >
> = {
  account: {
    copied: [
      "id",
      "issuer",
      "subject",
      "epoch",
      "restores",
      "version",
      "storedBytes",
      "liveRecords",
      "totalRecords",
      "createdAt",
      "lastUsedAt",
      "unusedWarningSentAt",
      "blockedAt",
    ],
    leftOut: {},
  },
  sync_record: {
    copied: [
      "kind",
      "recordId",
      "version",
      "fields",
      "fieldVersions",
      "deletedAt",
      "mergedInto",
      "discarded",
      "blankedAt",
    ],
    leftOut: { accountId: "The id of the account, once at the top" },
  },
  account_calendar: {
    copied: ["subscriptionId", "calendarId", "createdAt", "deletedAt"],
    leftOut: {
      accountId: "The id of the account, once at the top",
      addressKey:
        "A code of ours to compare school addresses. It says nothing to read",
    },
  },
  sync_accepted: {
    copied: ["changeId", "result", "kind", "recordId", "written", "acceptedAt"],
    leftOut: { accountId: "The id of the account, once at the top" },
  },
}

const ABOUT = {
  fr: [
    "Ce fichier contient tout ce que TimeCalendar garde sur ce compte.",
    "« items » contient ce que vous avez écrit ou choisi : agendas, matières, cours marqués, événements et tâches. Un élément supprimé garde ses textes 30 jours.",
    "Un événement qui se répète est écrit une fois, avec sa règle dans « repeat ». « partOf » dit qu'un événement remplace une seule date, ou que la répétition change à partir de ce jour. « dateMark » contient les dates retirées ou remplacées.",
    "« calendars » relie vos agendas à ceux du serveur. L'adresse de l'agenda n'y est pas : une autre personne a pu l'ajouter avant vous, et elle peut contenir un mot de passe.",
    "« receivedChanges » dit quand vos appareils ont envoyé une modification, pendant 180 jours. Il ne contient aucun texte.",
    "« login » est ce que garde le serveur de connexion. Un mot de passe n'y est gardé que sous une forme illisible, et il n'est pas dans ce fichier.",
    "Les heures sont en temps universel (UTC).",
  ],
  en: [
    "This file holds everything that TimeCalendar keeps about this account.",
    "“items” holds what you wrote or chose: calendars, subjects, marked classes, events and tasks. A deleted item keeps its texts for 30 days.",
    "An event that repeats is written once, with its rule in “repeat”. “partOf” says that an event replaces one date, or that the repetition changes from that day. “dateMark” holds the dates that were removed or replaced.",
    "“calendars” links your calendars to those of the server. The address of the calendar is not there: another person may have added it before you, and it can hold a password.",
    "“receivedChanges” says when your devices sent a change, for 180 days. It holds no text.",
    "“login” is what the sign-in server keeps. It keeps a password only in a form nobody can read, and it is not in this file.",
    "Times are in universal time (UTC).",
  ],
}

const read = <Row>(
  manager: Pick<DataSource, "query">,
  table: keyof typeof COPIED_TABLES,
  accountId: string,
): Promise<Row[]> => {
  const { copied } = COPIED_TABLES[table]
  return manager.query(
    `SELECT ${copied.map((column) => `"${column}"`).join(", ")}
     FROM "${table}" WHERE "${table === "account" ? "id" : "accountId"}" = $1`,
    [accountId],
  )
}

/** Counters come from Postgres as text. */
type Raw<Entity> = Omit<Entity, "version" | "storedBytes"> & {
  version: string
  storedBytes: string
}

/** A number of milliseconds is no date to read. 0: nobody typed it. */
const describeField = ({
  version,
  typed,
}: {
  version: number
  typed: number
}) => ({ version, typedAt: typed > 0 ? new Date(typed).toISOString() : null })

const describeItem = ({
  version,
  fieldVersions,
  ...item
}: Raw<SyncRecord>) => ({
  ...item,
  version: Number(version),
  fieldVersions: Object.fromEntries(
    Object.entries(fieldVersions).map(([name, field]) => [
      name,
      describeField(field),
    ]),
  ),
})

/** The schools of these calendars: the name of our own list, nobody's text. */
const readSchools = async (
  manager: Pick<DataSource, "query">,
  calendarIds: readonly string[],
): Promise<Map<string, string>> => {
  const rows: { id: string; name: string }[] = await manager.query(
    `SELECT c."id", s."name" FROM "calendar" c
     JOIN "school" s ON s."id" = c."schoolId" WHERE c."id" = ANY($1::uuid[])`,
    [calendarIds],
  )
  return new Map(rows.map(({ id, name }) => [id, name]))
}

/** Everything of one account, as it was at one moment. */
export const collectData = (
  dataSource: DataSource,
  accountId: string,
  login: LoginDetails | null,
) =>
  dataSource.transaction("REPEATABLE READ", async (manager) => {
    const [row] = await read<Raw<Account>>(manager, "account", accountId)
    if (!row) throw noAccount()
    const records = await read<Raw<SyncRecord>>(
      manager,
      "sync_record",
      accountId,
    )
    const links = await read<AccountCalendar>(
      manager,
      "account_calendar",
      accountId,
    )
    const accepted = await read<SyncAccepted>(
      manager,
      "sync_accepted",
      accountId,
    )
    const schools = await readSchools(
      manager,
      links.map(({ calendarId }) => calendarId),
    )
    const nameOf = (subscription: string): unknown =>
      records.find(
        ({ kind, recordId }) =>
          kind === "calendar" && recordId === subscription,
      )?.fields.name ?? null

    const items: Record<string, ReturnType<typeof describeItem>[]> = {}
    for (const record of records)
      (items[record.kind] ??= []).push(describeItem(record))
    return {
      about: ABOUT,
      madeAt: new Date(),
      account: Object.assign({}, row, {
        supportCode: supportCodeOf(accountId),
        version: Number(row.version),
        storedBytes: Number(row.storedBytes),
      }),
      login: login ?? "erased",
      items,
      calendars: links.map((link) =>
        Object.assign({}, link, {
          name: nameOf(link.subscriptionId),
          school: schools.get(link.calendarId) ?? null,
        }),
      ),
      receivedChanges: accepted,
    }
  })

/** Only for its owner, and never over something that exists: not a terminal. */
const createFile = async (path: string): Promise<FileHandle> => {
  if (path === "-") throw notAFile()
  try {
    return await open(path, "wx", 0o600)
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === "EEXIST") throw notAFile()
    throw new SupportError(
      code === "ENOENT"
        ? "The folder of this file does not exist"
        : "This file cannot be written",
    )
  }
}

const notAFile = () =>
  new SupportError(
    "--file is the path of a new file. This one exists, or is a terminal. Nothing was written.",
  )

export const copyData: SupportCommand = {
  help: "writes everything we hold about an account in a new JSON file, for the person who asks for it",
  needs: ["account", "file"],
  run: async ({ dataSource, settings, print }, { account, file }) => {
    const { issuer, subject } = await findAccount({ dataSource }, account!)
    const logins = new LoginAdmin(settings)
    if (logins.issuer !== issuer)
      throw new SupportError(
        "The login server of this account is not configured here, so the copy would not be complete. Nothing was written.",
      )
    // An account can outlive its login: the copy says so.
    const login = await logins.readDetails(subject).catch((error: unknown) => {
      if (error instanceof LoginGone) return null
      throw error
    })
    const target = await createFile(file!)
    try {
      const data = await collectData(dataSource, account!, login)
      await target.writeFile(`${JSON.stringify(data, null, 2)}\n`)
      await target.close()
      const count = Object.values(data.items).flat().length
      print(`Items written: ${count}`)
      print(`File: ${file}`)
    } catch (error) {
      await target.close().catch(() => undefined)
      await rm(file!, { force: true })
      throw error
    }
  },
}
