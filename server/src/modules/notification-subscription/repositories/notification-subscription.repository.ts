import { Injectable } from "@nestjs/common"
import { createHash } from "crypto"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { NotificationFrequency } from "modules/notification-subscription/models/notification-frequency.enum"
import { NotificationLocale } from "modules/notification-subscription/models/notification-locale"
import { DataSource } from "typeorm"

const hashFcmToken = (fcmToken: string): string =>
  createHash("sha256").update(fcmToken).digest("hex")

@Injectable()
export class NotificationSubscriptionRepository {
  constructor(private readonly dataSource: DataSource) {}

  async isActiveWithToken(
    subscriptionId: string,
    fcmToken: string,
    calendarIds?: readonly string[],
  ): Promise<boolean> {
    const uniqueCalendarIds =
      calendarIds && calendarIds.length > 0
        ? Array.from(new Set(calendarIds))
        : []

    if (uniqueCalendarIds.length > 0) {
      const rows: { exists: boolean }[] = await this.dataSource.query(
        `SELECT EXISTS (
           SELECT 1
           FROM "notification_subscription" ns
           JOIN "fcm_notification_channel" fcm
             ON fcm."notificationSubscriptionId" = ns."id"
           WHERE ns."id" = $1
             AND ns."isActive" = true
             AND fcm."token" = $2
             AND (
               SELECT COUNT(DISTINCT cns."calendarId")
               FROM "calendar_notification_subscription" cns
               JOIN "calendar" c
                 ON c."id" = cns."calendarId"
               WHERE cns."notificationSubscriptionId" = ns."id"
                 AND cns."calendarId" = ANY($3::uuid[])
                 AND c."deletedAt" IS NULL
             ) = cardinality($3::uuid[])
         ) AS "exists"`,
        [subscriptionId, fcmToken, uniqueCalendarIds],
      )
      return rows[0]?.exists === true
    }

    const rows: { exists: boolean }[] = await this.dataSource.query(
      `SELECT EXISTS (
         SELECT 1
         FROM "notification_subscription" ns
         JOIN "fcm_notification_channel" fcm
           ON fcm."notificationSubscriptionId" = ns."id"
         WHERE ns."id" = $1
           AND ns."isActive" = true
           AND fcm."token" = $2
       ) AS "exists"`,
      [subscriptionId, fcmToken],
    )
    return rows[0]?.exists === true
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

  async deleteByFcmToken(
    fcmToken: string,
    clientGeneration?: number,
  ): Promise<boolean> {
    const tokenHash = hashFcmToken(fcmToken)
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        tokenHash,
      ])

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
        [tokenHash, clientGeneration ?? null],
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
    },
    calendars: Calendar[],
    fcmToken: string,
    clientGeneration?: number,
  ): Promise<NotificationSubscription | null> {
    const calendarIds = Array.from(new Set(calendars.map((c) => c.id)))
    const tokenHash = hashFcmToken(fcmToken)

    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        tokenHash,
      ])

      const revokedRows: { revokedGeneration: string | null }[] =
        await manager.query(
          `SELECT "revokedGeneration"
           FROM "revoked_fcm_token"
           WHERE "tokenHash" = $1`,
          [tokenHash],
        )

      if (revokedRows.length > 0) {
        const revokedGen = revokedRows[0].revokedGeneration
        if (
          clientGeneration !== undefined &&
          revokedGen !== null &&
          BigInt(clientGeneration) <= BigInt(revokedGen)
        ) {
          // Stale PUT from before or at the revocation generation: ignore so it
          // cannot recreate a revoked subscription.
          return null
        }
        await manager.query(
          `DELETE FROM "revoked_fcm_token" WHERE "tokenHash" = $1`,
          [tokenHash],
        )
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
           ("frequency", "nbDaysAhead", "isActive", "locale", "timezone")
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          subscriptionData.frequency,
          subscriptionData.nbDaysAhead,
          subscriptionData.isActive,
          subscriptionData.locale,
          subscriptionData.timezone,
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
