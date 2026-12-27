import {
  RETENTION_ACCEPTED_CHANGES_DAYS,
  RETENTION_CLOSED_ACCOUNT_DAYS,
  RETENTION_DELETED_ITEM_TEXTS_DAYS,
} from "config/constants"
import {
  LoginAdmin,
  LoginGone,
} from "modules/account/deletion/outside/login-admin"
import { describeSafely } from "modules/account/deletion/outside/outside-error"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import { dateMarkKind } from "modules/sync/kinds/date-mark.model"
import { personalEventKind } from "modules/sync/kinds/personal-event.model"
import { SYNC_KINDS } from "modules/sync/kinds/sync-kinds.model"
import { logNameOf } from "modules/sync/report/log-name"
import {
  readWanted,
  supportCodeOf,
  type Wanted,
} from "modules/support/support-code"
import type {
  SupportCommand,
  SupportTools,
} from "modules/support/support-command"
import { SupportError } from "modules/support/support-error"
import { Between, type FindOptionsWhere, In } from "typeorm"

interface Found {
  open: Account[]
  closed: ClosedAccount[]
}

const date = (value: Date | null) => value?.toISOString() ?? "no"

/** From an address, a code or an id. A deleted account has an address for a day. */
const find = async (
  { dataSource: { manager }, settings }: SupportTools,
  wanted: Wanted,
): Promise<Found> => {
  let where: FindOptionsWhere<Account & ClosedAccount>
  if (wanted.by === "address") {
    const logins = new LoginAdmin(settings)
    const subjects = await logins.findByAddress(wanted.address)
    if (subjects.length === 0)
      throw new SupportError(
        "No login has this address. With Sign in with Apple it may be a hidden one: the person finds it on their iPhone, in Settings, their name, Sign in with Apple, TimeCalendar.",
      )
    where = { issuer: logins.issuer!, subject: In(subjects) }
  } else {
    const { from, to } =
      wanted.by === "id" ? { from: wanted.id, to: wanted.id } : wanted
    where = { id: Between(from, to) }
  }
  return {
    open: await manager.find(Account, { where, order: { id: "ASC" } }),
    closed: await manager.find(ClosedAccount, { where, order: { id: "ASC" } }),
  }
}

/** Counts by kind. A kind this server does not know may be any text. */
const describeItems = async (
  { dataSource }: SupportTools,
  accountId: string,
): Promise<string[]> => {
  const rows: Record<"kind" | "live" | "kept" | "markers", string>[] =
    await dataSource.query(
      `SELECT CASE WHEN "kind" = ANY($2::text[]) THEN "kind" ELSE 'other' END AS "kind",
         count(*) FILTER (WHERE "deletedAt" IS NULL) AS "live",
         count(*) FILTER (WHERE ${CAN_COME_BACK}) AS "kept",
         count(*) FILTER (WHERE "deletedAt" IS NOT NULL) AS "markers"
       FROM "sync_record" WHERE "accountId" = $1 GROUP BY 1 ORDER BY 1`,
      [
        accountId,
        SYNC_KINDS.map(({ kind }) => kind),
        RETENTION_DELETED_ITEM_TEXTS_DAYS,
      ],
    )
  if (rows.length === 0) return ["Items: none"]
  return rows.map(
    ({ kind, live, kept, markers }) =>
      `Items ${kind}: ${live} live, ${markers} deleted, ${kept} of them can still come back`,
  )
}

/** SQL on `sync_record`. $3 is the number of days the texts are kept. */
const CAN_COME_BACK = `"deletedAt" > now() - make_interval(days => $3::int)
  AND "blankedAt" IS NULL AND "mergedInto" IS NULL AND "fields" <> '{}'`

/**
 * A series and its later parts are one event. A changed date is not a removed one. Those
 * after the end of their series count too: the account keeps them.
 */
const describeSeries = async (
  { dataSource }: SupportTools,
  accountId: string,
): Promise<string[]> => {
  const [{ series, changed, removed }]: Record<
    "series" | "changed" | "removed",
    string
  >[] = await dataSource.query(
    `WITH "event" AS (
       SELECT jsonb_typeof("fields"->'repeat') IS NOT DISTINCT FROM 'object' AS "repeats",
         coalesce("fields"#>>'{partOf,event}', "recordId") AS "family",
         "fields"#>>'{partOf,day}' AS "day"
       FROM "sync_record"
       WHERE "accountId" = $1 AND "kind" = $2 AND "deletedAt" IS NULL
     ), "family" AS (SELECT DISTINCT "family" AS "id" FROM "event" WHERE "repeats"),
     "changed" AS (
       SELECT "family", "day" FROM "event"
       WHERE NOT "repeats" AND "day" IS NOT NULL
         AND "family" IN (SELECT "id" FROM "family")
     )
     SELECT (SELECT count(*) FROM "family") AS "series",
       (SELECT count(*) FROM "changed") AS "changed",
       (SELECT count(*) FROM "sync_record"
        WHERE "accountId" = $1 AND "kind" = $3 AND "deletedAt" IS NULL
          AND "fields"->'hidden' = 'true'
          AND "fields"#>>'{date,event}' IN (SELECT "id" FROM "family")
          AND NOT EXISTS (
            SELECT 1 FROM "changed" WHERE "family" = "fields"#>>'{date,event}'
              AND "day" = "fields"#>>'{date,day}')) AS "removed"`,
    [accountId, personalEventKind.kind, dateMarkKind.kind],
  )
  return series === "0"
    ? []
    : [
        `Events that repeat: ${series}, with ${changed} changed dates and ${removed} removed dates kept in the account`,
      ]
}

const describeLogin = async (
  { settings }: SupportTools,
  { issuer, subject }: Account,
): Promise<string> => {
  const logins = new LoginAdmin(settings)
  if (logins.issuer !== issuer)
    return "Login: not checked, this server does not manage it"
  try {
    const { createdAt, providers } = await logins.readDetails(subject)
    const names = providers.map(({ name }) => name).join(", ")
    return `Login: created ${date(createdAt)}, signs in with ${names || "the email address only"}`
  } catch (error) {
    return error instanceof LoginGone
      ? "Login: the login server no longer has it, nobody can sign in to this account"
      : `Login: not checked (${describeSafely(error)})`
  }
}

const describeOpen = async (
  tools: SupportTools,
  account: Account,
): Promise<string[]> => {
  const [{ links, lastChange }]: { links: string; lastChange: Date | null }[] =
    await tools.dataSource.query(
      `SELECT
         (SELECT count(*) FROM "account_calendar"
          WHERE "accountId" = $1 AND "deletedAt" IS NULL) AS "links",
         (SELECT max("acceptedAt") FROM "sync_accepted"
          WHERE "accountId" = $1) AS "lastChange"`,
      [account.id],
    )
  return [
    `Account: ${account.id}`,
    `Support code: ${supportCodeOf(account.id)}`,
    `Name in the logs: ${logNameOf(account.id)}`,
    `Created: ${date(account.createdAt)}`,
    `Last used: ${date(account.lastUsedAt)}`,
    `Last change accepted: ${lastChange ? date(lastChange) : `none in ${RETENTION_ACCEPTED_CHANGES_DAYS} days`}`,
    `Blocked: ${date(account.blockedAt)}`,
    "Deleted: no",
    `Last 30 days before deletion, for not being used, started: ${date(account.unusedWarningSentAt)}`,
    `Counter: ${account.version}`,
    `Epoch: ${account.epoch}`,
    `Restores: ${account.restores.length}`,
    `Stored: ${account.storedBytes} bytes, ${account.liveRecords} live items of ${account.totalRecords}`,
    ...(await describeItems(tools, account.id)),
    ...(await describeSeries(tools, account.id)),
    `Calendars linked to the server: ${links}`,
    await describeLogin(tools, account),
  ]
}

const describeClosed = (closed: ClosedAccount): string[] => [
  `Account: ${closed.id}`,
  `Support code: ${supportCodeOf(closed.id)}`,
  `Name in the logs: ${logNameOf(closed.id)}`,
  `Deleted: ${date(closed.closedAt)}`,
  `Deletion record written: ${date(closed.recordWrittenAt)}`,
  `Login erased: ${date(closed.loginErasedAt)}`,
  closed.recordWrittenAt && closed.loginErasedAt
    ? "The deletion is finished."
    : "The deletion is not finished: finish-deletion tries again now.",
]

/** Enough to choose, and nothing of the person. */
const describeChoice = ({ open, closed }: Found): string[] => [
  "Several accounts match. Look up the address of the person instead. When it is hidden, ask when they started, then look up the whole id:",
  ...open.map(
    ({ id, createdAt, lastUsedAt }) =>
      `${id}, created ${date(createdAt)}, last used ${date(lastUsedAt)}`,
  ),
  ...closed.map(({ id, closedAt }) => `${id}, deleted ${date(closedAt)}`),
]

export const lookUp: SupportCommand = {
  help: "says the state of an account. Give the address, the support code or the id on standard input",
  needs: [],
  run: async (tools) => {
    const wanted = readWanted(await tools.readInput())
    if (!wanted)
      throw new SupportError(
        "This is neither an address, nor a support code like 0D52-1F3A, nor the id of an account",
      )
    const found = await find(tools, wanted)
    const count = found.open.length + found.closed.length
    if (count === 0)
      throw new SupportError(
        wanted.by === "address"
          ? "A login has this address, and it never started an account"
          : `No account has this code or this id. One that was deleted is forgotten after ${RETENTION_CLOSED_ACCOUNT_DAYS} days.`,
      )
    const lines =
      count > 1
        ? describeChoice(found)
        : found.open[0]
          ? await describeOpen(tools, found.open[0])
          : describeClosed(found.closed[0])
    for (const line of lines) tools.print(line)
  },
}
