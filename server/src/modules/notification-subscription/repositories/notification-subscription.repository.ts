import { Injectable } from "@nestjs/common"
import { createHash } from "crypto"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { NotificationLocale } from "modules/notification-subscription/models/notification-locale"
import { DataSource } from "typeorm"

export const hashFcmToken = (fcmToken: string): string =>
  createHash("sha256").update(fcmToken).digest("hex")

export interface BackgroundSubscription {
  subscriptionId: string
  token: string
  calendarIds: string[]
}

export interface ActiveSubscriptionLookupItem {
  subscriptionId: string
  token: string
  calendarIds: readonly string[]
}

export interface ActiveSubscriptionMatch {
  token: string
  refreshesInBackground: boolean
}

@Injectable()
export class NotificationSubscriptionRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * The subscription as it is now, or null when it is off, has another token,
   * or lost one of the calendars.
   */
  async findActiveWithToken(
    subscriptionId: string,
    fcmToken: string,
    calendarIds: readonly string[],
  ): Promise<{ refreshesInBackground: boolean } | null> {
    const rows: { refreshesInBackground: boolean }[] =
      await this.dataSource.query(
        `SELECT ns."refreshesInBackground"
       FROM "notification_subscription" ns
       JOIN "fcm_notification_channel" fcm
         ON fcm."notificationSubscriptionId" = ns."id"
       WHERE ns."id" = $1
         AND ns."isActive" = true
         AND fcm."token" = $2
         AND (
           SELECT COUNT(*)
           FROM "calendar_notification_subscription" cns
           JOIN "calendar" c
             ON c."id" = cns."calendarId"
           WHERE cns."notificationSubscriptionId" = ns."id"
             AND cns."calendarId" = ANY($3::uuid[])
             AND c."deletedAt" IS NULL
         ) = cardinality($3::uuid[])`,
        [subscriptionId, fcmToken, Array.from(new Set(calendarIds))],
      )
    return rows[0] ?? null
  }

  /**
   * Batched counterpart to `findActiveWithToken` for multicast push delivery.
   * Revalidates all subscriptions, tokens, and source calendars in one SQL
   * roundtrip using `unnest`.
   */
  async findActiveWithTokens(
    items: readonly ActiveSubscriptionLookupItem[],
  ): Promise<Map<string, ActiveSubscriptionMatch>> {
    const subscriptionIds: string[] = []
    const tokens: string[] = []
    const calendarIdLists: string[] = []

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (!item.calendarIds || item.calendarIds.length === 0) continue
      const uniqueIds = Array.from(new Set(item.calendarIds))
      if (uniqueIds.length === 0) continue
      subscriptionIds.push(item.subscriptionId)
      tokens.push(item.token)
      calendarIdLists.push(uniqueIds.join(","))
    }

    if (subscriptionIds.length === 0) return new Map()

    const rows: Array<{
      subscriptionId: string
      token: string
      refreshesInBackground: boolean
    }> = await this.dataSource.query(
      `WITH input AS (
         SELECT sub_id, tok, string_to_array(cids, ',')::uuid[] AS cal_ids
         FROM unnest($1::uuid[], $2::text[], $3::text[]) AS t(sub_id, tok, cids)
       )
       SELECT ns."id" AS "subscriptionId",
              fcm."token",
              ns."refreshesInBackground"
       FROM input i
       JOIN "notification_subscription" ns
         ON ns."id" = i.sub_id
        AND ns."isActive" = true
       JOIN "fcm_notification_channel" fcm
         ON fcm."notificationSubscriptionId" = ns."id"
        AND fcm."token" = i.tok
       WHERE cardinality(i.cal_ids) > 0
         AND (
           SELECT COUNT(DISTINCT cns."calendarId")
           FROM "calendar_notification_subscription" cns
           JOIN "calendar" c
             ON c."id" = cns."calendarId"
           WHERE cns."notificationSubscriptionId" = ns."id"
             AND cns."calendarId" = ANY(i.cal_ids)
             AND c."deletedAt" IS NULL
         ) = cardinality(i.cal_ids)`,
      [subscriptionIds, tokens, calendarIdLists],
    )

    const result = new Map<string, ActiveSubscriptionMatch>()
    for (let i = 0; i < rows.length; i++) {
      result.set(rows[i].subscriptionId, {
        token: rows[i].token,
        refreshesInBackground: rows[i].refreshesInBackground,
      })
    }
    return result
  }

  /**
   * One page, in the order of the ids, of the subscriptions with notifications
   * on whose app refreshes in the background, with their calendars that still
   * exist.
   */
  async findRefreshingInBackground(
    afterId: string | null,
    limit: number,
  ): Promise<BackgroundSubscription[]> {
    const query =
      afterId === null
        ? `SELECT ns."id" AS "subscriptionId", fcm."token",
                  array_agg(c."id") AS "calendarIds"
           FROM "notification_subscription" ns
           JOIN "fcm_notification_channel" fcm
             ON fcm."notificationSubscriptionId" = ns."id"
           JOIN "calendar_notification_subscription" cns
             ON cns."notificationSubscriptionId" = ns."id"
           JOIN "calendar" c
             ON c."id" = cns."calendarId" AND c."deletedAt" IS NULL
           WHERE ns."refreshesInBackground" = true
             AND ns."isActive" = true
           GROUP BY ns."id", fcm."token"
           ORDER BY ns."id"
           LIMIT $1`
        : `SELECT ns."id" AS "subscriptionId", fcm."token",
                  array_agg(c."id") AS "calendarIds"
           FROM "notification_subscription" ns
           JOIN "fcm_notification_channel" fcm
             ON fcm."notificationSubscriptionId" = ns."id"
           JOIN "calendar_notification_subscription" cns
             ON cns."notificationSubscriptionId" = ns."id"
           JOIN "calendar" c
             ON c."id" = cns."calendarId" AND c."deletedAt" IS NULL
           WHERE ns."refreshesInBackground" = true
             AND ns."isActive" = true
             AND ns."id" > $1::uuid
           GROUP BY ns."id", fcm."token"
           ORDER BY ns."id"
           LIMIT $2`
    return this.dataSource.query(
      query,
      afterId === null ? [limit] : [afterId, limit],
    )
  }

  async deleteById(subscriptionId: string): Promise<boolean> {
    const deleted: { id: string }[] = await this.dataSource.query(
      `WITH deleted AS (
         DELETE FROM "notification_subscription"
         WHERE "id" = $1
         RETURNING "id"
       )
       SELECT "id" FROM deleted`,
      [subscriptionId],
    )
    return deleted.length > 0
  }

  async deleteByIds(subscriptionIds: readonly string[]): Promise<number> {
    if (subscriptionIds.length === 0) return 0
    const deleted: { id: string }[] = await this.dataSource.query(
      `WITH deleted AS (
         DELETE FROM "notification_subscription"
         WHERE "id" = ANY($1::uuid[])
         RETURNING "id"
       )
       SELECT "id" FROM deleted`,
      [Array.from(new Set(subscriptionIds))],
    )
    return deleted.length
  }

  async deleteByFcmToken(
    fcmToken: string,
    clientGeneration?: number | null,
  ): Promise<boolean> {
    const tokenHash = hashFcmToken(fcmToken)
    const normalizedGen = clientGeneration ?? undefined
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        tokenHash,
      ])

      if (normalizedGen !== undefined) {
        const existingRows: { lastClientGeneration: string | null }[] =
          await manager.query(
            `SELECT ns."lastClientGeneration"
             FROM "notification_subscription" ns
             JOIN "fcm_notification_channel" fcm
               ON fcm."notificationSubscriptionId" = ns."id"
             WHERE fcm."token" = $1
             LIMIT 1`,
            [fcmToken],
          )
        const existingGen = existingRows[0]?.lastClientGeneration ?? null
        if (
          existingGen !== null &&
          BigInt(normalizedGen) < BigInt(existingGen)
        ) {
          // Stale unsubscribe from an earlier generation than the active
          // subscription: ignore so a delayed revoke cannot delete a newer
          // re-subscription.
          return false
        }
      }

      const deleted: { id: string }[] = await manager.query(
        `WITH deleted AS (
           DELETE FROM "notification_subscription" ns
           USING "fcm_notification_channel" fcm
           WHERE fcm."notificationSubscriptionId" = ns."id"
             AND fcm."token" = $1
           RETURNING ns."id"
         )
         SELECT "id" FROM deleted`,
        [fcmToken],
      )

      // Record a hashed revocation fence so an older in-flight PUT for this
      // token (e.g. a timed-out request whose HTTP handler kept running) cannot
      // resurrect the subscription after unsubscribe returns 204.
      await manager.query(
        `INSERT INTO "revoked_fcm_token" ("tokenHash", "revokedGeneration", "revokedAt")
         VALUES ($1, $2, now())
         ON CONFLICT ("tokenHash") DO UPDATE
           SET "revokedGeneration" = CASE
                 WHEN "revoked_fcm_token"."revokedGeneration" IS NULL THEN EXCLUDED."revokedGeneration"
                 WHEN EXCLUDED."revokedGeneration" IS NULL THEN "revoked_fcm_token"."revokedGeneration"
                 ELSE GREATEST("revoked_fcm_token"."revokedGeneration", EXCLUDED."revokedGeneration")
               END,
               "revokedAt" = now()`,
        [tokenHash, normalizedGen ?? null],
      )

      return deleted.length > 0
    })
  }

  async createOrUpdateSubscription(
    subscriptionData: {
      frequency: NotificationFrequency
      nbDaysAhead: number
      isActive: boolean
      locale: NotificationLocale
      timezone: string
      refreshesInBackground: boolean
    },
    calendars: Calendar[],
    fcmToken: string,
    clientGeneration?: number | null,
  ): Promise<NotificationSubscription | null> {
    const calendarIds = Array.from(new Set(calendars.map((c) => c.id)))
    const tokenHash = hashFcmToken(fcmToken)
    const normalizedGen = clientGeneration ?? undefined

    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        tokenHash,
      ])

      // Keep the revocation fence intact across newer PUTs so an even older
      // delayed PUT still hits the fence and cannot overwrite or resurrect.
      if (normalizedGen !== undefined) {
        const revokedRows: { revokedGeneration: string | null }[] =
          await manager.query(
            `SELECT "revokedGeneration"
             FROM "revoked_fcm_token"
             WHERE "tokenHash" = $1`,
            [tokenHash],
          )
        const revokedGen = revokedRows[0]?.revokedGeneration ?? null
        if (
          revokedGen !== null &&
          BigInt(normalizedGen) <= BigInt(revokedGen)
        ) {
          return null
        }

        const existingRows: { lastClientGeneration: string | null }[] =
          await manager.query(
            `SELECT ns."lastClientGeneration"
             FROM "notification_subscription" ns
             JOIN "fcm_notification_channel" fcm
               ON fcm."notificationSubscriptionId" = ns."id"
             WHERE fcm."token" = $1
             LIMIT 1`,
            [fcmToken],
          )
        const existingGen = existingRows[0]?.lastClientGeneration ?? null
        if (
          existingGen !== null &&
          BigInt(normalizedGen) < BigInt(existingGen)
        ) {
          return null
        }
      }

      // Fast single-statement atomic CTE update for existing subscriptions (the
      // dominant mobile path on app launch / preference change).
      const updatedRows: NotificationSubscription[] = await manager.query(
        `WITH target AS (
           SELECT "notificationSubscriptionId" AS id
           FROM "fcm_notification_channel"
           WHERE "token" = $1
           LIMIT 1
         ),
         upd AS (
           UPDATE "notification_subscription" ns
           SET "frequency" = $2,
               "nbDaysAhead" = $3,
               "isActive" = $4,
               "locale" = $5,
               "timezone" = $6,
               "refreshesInBackground" = $9,
               "lastClientGeneration" = CASE
                 WHEN $8::bigint IS NULL THEN ns."lastClientGeneration"
                 WHEN ns."lastClientGeneration" IS NULL THEN $8::bigint
                 ELSE GREATEST(ns."lastClientGeneration", $8::bigint)
               END,
               "updatedAt" = now()
           FROM target t
           WHERE ns."id" = t.id
           RETURNING ns.*
         ),
         del AS (
           DELETE FROM "calendar_notification_subscription"
           WHERE "notificationSubscriptionId" IN (SELECT id FROM target)
             AND NOT ("calendarId" = ANY($7::uuid[]))
         ),
         ins AS (
           INSERT INTO "calendar_notification_subscription"
             ("notificationSubscriptionId", "calendarId")
           SELECT t.id, cid
           FROM target t
           CROSS JOIN unnest($7::uuid[]) AS cid
           ON CONFLICT DO NOTHING
         )
         SELECT * FROM upd`,
        [
          fcmToken,
          subscriptionData.frequency,
          subscriptionData.nbDaysAhead,
          subscriptionData.isActive,
          subscriptionData.locale,
          subscriptionData.timezone,
          calendarIds,
          normalizedGen ?? null,
          subscriptionData.refreshesInBackground,
        ],
      )

      if (updatedRows.length > 0) {
        return Object.assign(new NotificationSubscription(), updatedRows[0], {
          calendars,
        })
      }

      // Create path (new device token)
      const [inserted]: NotificationSubscription[] = await manager.query(
        `INSERT INTO "notification_subscription"
           ("frequency", "nbDaysAhead", "isActive", "locale", "timezone", "lastClientGeneration", "refreshesInBackground")
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          subscriptionData.frequency,
          subscriptionData.nbDaysAhead,
          subscriptionData.isActive,
          subscriptionData.locale,
          subscriptionData.timezone,
          normalizedGen ?? null,
          subscriptionData.refreshesInBackground,
        ],
      )

      await manager.query(
        `INSERT INTO "fcm_notification_channel" ("token", "notificationSubscriptionId")
         VALUES ($1, $2)`,
        [fcmToken, inserted.id],
      )

      if (calendarIds.length > 0) {
        await manager.query(
          `INSERT INTO "calendar_notification_subscription"
             ("notificationSubscriptionId", "calendarId")
           SELECT $1::uuid, cid
           FROM unnest($2::uuid[]) AS cid
           ON CONFLICT DO NOTHING`,
          [inserted.id, calendarIds],
        )
      }

      return Object.assign(new NotificationSubscription(), inserted, {
        calendars,
      })
    })
  }
}
