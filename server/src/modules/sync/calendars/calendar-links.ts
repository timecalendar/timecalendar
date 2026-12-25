import { isLongSeries } from "modules/calendar/helpers/refresh-problem"
import type { CalendarRefresh } from "modules/calendar/models/calendar-refresh.entity"
import type { Calendar } from "modules/calendar/models/calendar.entity"
import { addressKeyOf } from "modules/sync/calendars/address-key"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import type { CalendarOnServer } from "modules/sync/models/calendar-on-server.model"
import { type EntityManager, In } from "typeorm"

// Every query between an account and the calendars of the server. The account
// is always the one of the token. An address is read to compute its key, and
// goes no further.

/** A calendar of the server, as one account knows it. */
export interface KnownCalendar {
  addressKey: string
  /** Its link failed for days and never worked since. */
  isStopped: boolean
  shown: CalendarOnServer
}

type ShownRow = Pick<
  Calendar,
  "id" | "token" | "name" | "schoolName" | "lastUpdatedAt" | "createdAt"
> & { schoolId: string | null }

/** Null when nothing was refreshed since the table exists. */
interface RefreshRow {
  failingSince: CalendarRefresh["failingSince"]
  failedDays: number | null
}

/** The same values as `CalendarRepository.findPublicByToken`. */
const SHOWN = `c."id", c."token", c."name", c."schoolId", c."lastUpdatedAt",
  c."createdAt", COALESCE(NULLIF(s."name", ''), c."schoolName") AS "schoolName"`

const REFRESH = `r."failingSince", r."failedDays"`

const FROM_CALENDAR = `"calendar" c LEFT JOIN "school" s
  ON s."id" = c."schoolId" AND s."deletedAt" IS NULL
  LEFT JOIN "calendar_refresh" r ON r."calendarId" = c."id"`

const toKnown = (
  { failingSince, failedDays, ...shown }: ShownRow & RefreshRow,
  addressKey: string,
): KnownCalendar => ({
  addressKey,
  isStopped:
    failingSince !== null &&
    // A success that the table of the refreshes missed.
    shown.lastUpdatedAt < failingSince &&
    isLongSeries({ failingSince, failedDays: failedDays ?? 0 }, new Date()),
  shown,
})

/**
 * The calendars of this account, by the id of their subscription. One that the
 * server no longer has is not there, by the rule that makes
 * `POST /v1/calendars/sync` answer `not_found`.
 */
export const loadLinkedCalendars = async (
  manager: EntityManager,
  accountId: string,
): Promise<Map<string, KnownCalendar>> => {
  const rows: (ShownRow &
    RefreshRow & { subscriptionId: string; addressKey: string })[] =
    await manager.query(
      `SELECT l."subscriptionId", l."addressKey", ${REFRESH}, ${SHOWN}
       FROM ${FROM_CALENDAR}
       JOIN "account_calendar" l ON l."calendarId" = c."id"
       WHERE l."accountId" = $1 AND l."deletedAt" IS NULL
         AND c."deletedAt" IS NULL`,
      [accountId],
    )
  return new Map(
    rows.map(({ subscriptionId, addressKey, ...row }) => [
      subscriptionId,
      toKnown(row, addressKey),
    ]),
  )
}

/**
 * The calendars of the server with these tokens, by token.
 *
 * `forLink` keeps each one until the end of the transaction. The job for unused
 * calendars then leaves it. When that job, or support, is already deleting it,
 * this waits, and does not find it.
 */
export const loadCalendarsByToken = async (
  manager: EntityManager,
  accountId: string,
  tokens: readonly string[],
  { forLink = false } = {},
): Promise<Map<string, KnownCalendar>> => {
  // Postgres refuses a text with NUL, and no token has one.
  const possible = [...new Set(tokens)].filter((token) => !token.includes("\0"))
  if (possible.length === 0) return new Map()
  const rows: (ShownRow & RefreshRow & { url: string; customData: unknown })[] =
    await manager.query(
      `SELECT c."url", c."customData", ${REFRESH}, ${SHOWN}
       FROM ${FROM_CALENDAR}
       WHERE c."token" = ANY($1::text[]) AND c."deletedAt" IS NULL
       ${forLink ? "FOR KEY SHARE OF c" : ""}`,
      [possible],
    )
  return new Map(
    rows.map(({ url, customData, ...row }) => {
      const source = { url, customData, schoolId: row.schoolId }
      return [row.token, toKnown(row, addressKeyOf(accountId, source))]
    }),
  )
}

/** Ends the links of these subscriptions. The calendars stay. */
export const endLinks = async (
  manager: EntityManager,
  accountId: string,
  subscriptions: readonly string[],
  now: Date,
) => {
  if (subscriptions.length === 0) return
  await manager.update(
    AccountCalendar,
    { accountId, subscriptionId: In(subscriptions) },
    { deletedAt: now },
  )
}

/**
 * Links these subscriptions. One of them may already have a link, to a calendar that
 * stopped or that the server no longer has: the new one takes its place.
 */
export const createLinks = async (
  manager: EntityManager,
  accountId: string,
  calendars: ReadonlyMap<string, KnownCalendar>,
) => {
  if (calendars.size === 0) return
  // Deleting a calendar for good takes its links along. The link of one that is only
  // marked as deleted holds the address, and must give it back.
  await manager.query(
    `DELETE FROM "account_calendar" l USING "calendar" c
     WHERE c."id" = l."calendarId"
       AND l."accountId" = $1 AND l."deletedAt" IS NULL
       AND (l."subscriptionId" = ANY($2::text[])
         OR (c."deletedAt" IS NOT NULL AND l."addressKey" = ANY($3::text[])))`,
    [
      accountId,
      [...calendars.keys()],
      [...calendars.values()].map(({ addressKey }) => addressKey),
    ],
  )
  await manager.insert(
    AccountCalendar,
    [...calendars].map(([subscriptionId, { addressKey, shown }]) => ({
      accountId,
      subscriptionId,
      calendarId: shown.id,
      addressKey,
    })),
  )
}
