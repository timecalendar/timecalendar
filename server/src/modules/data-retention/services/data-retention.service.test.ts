import { NestExpressApplication } from "@nestjs/platform-express"
import { subDays } from "date-fns"
import { Account } from "modules/account/models/account.entity"
import { CalendarLog } from "modules/calendar-log/models/calendar-log.entity"
import { CalendarFailure } from "modules/calendar-sync/models/calendar-failure.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarContent } from "modules/calendar/models/calendar-content.entity"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataRetentionModule } from "modules/data-retention/data-retention.module"
import { DataRetentionService } from "modules/data-retention/services/data-retention.service"
import { MigrationReport } from "modules/migration-report/models/migration-report.entity"
import { notificationSubscriptionFactory } from "modules/notification-subscription/factories/notification-subscription.factory"
import { FcmNotificationChannel } from "modules/notification-subscription/models/entities/fcm-notification-channel.entity"
import { NotificationSubscription } from "modules/notification-subscription/models/entities/notification-subscription.entity"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { CalendarSubject } from "modules/subject/models/calendar-subject.entity"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"
import { v4 as uuid } from "uuid"

describe("DataRetentionService", () => {
  let app: NestExpressApplication
  let service: DataRetentionService
  let dataSource: DataSource

  const NOW = new Date("2026-12-11T03:00:00.000Z")

  beforeAll(async () => {
    app = await createTestApp({ imports: [DataRetentionModule] })
    service = app.get(DataRetentionService)
    dataSource = app.get(DataSource)
  })

  it("exposes all 6 retention policies with the expected default windows", () => {
    expect(service.getPolicies()).toEqual([
      { name: "inactive_calendars", retentionDays: 365 },
      { name: "calendar_logs", retentionDays: 365 },
      { name: "calendar_failures", retentionDays: 90 },
      { name: "migration_reports", retentionDays: 180 },
      { name: "stale_notification_subscriptions", retentionDays: 90 },
      { name: "revoked_fcm_tokens", retentionDays: 1 },
    ])
  })

  it("prunes expired rows across all policies while keeping recent/active rows intact", async () => {
    // 1. Inactive calendars (365d) + cascaded content/subjects/logs + soft-deleted
    const staleCalendar = await calendarFactory().create({
      lastAccessedAt: subDays(NOW, 366),
    })
    const softDeletedCalendar = await calendarFactory().create({
      lastAccessedAt: subDays(NOW, 1),
    })
    await dataSource.query(
      `UPDATE "calendar" SET "deletedAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 1), softDeletedCalendar.id],
    )
    const activeCalendar = await calendarFactory().create({
      lastAccessedAt: subDays(NOW, 364),
    })

    await dataSource.getRepository(CalendarSubject).save([
      { calendar: staleCalendar, subjects: [] },
      { calendar: activeCalendar, subjects: [] },
    ])

    // 2. Calendar logs (365d) on an active calendar
    const oldLog = await dataSource.getRepository(CalendarLog).save({
      calendar: activeCalendar,
      calendarChange: { oldItems: [], newItems: [], changedItems: [] },
    })
    await dataSource.query(
      `UPDATE "calendar_log" SET "createdAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 366), oldLog.id],
    )
    const recentLog = await dataSource.getRepository(CalendarLog).save({
      calendar: activeCalendar,
      calendarChange: { oldItems: [], newItems: [], changedItems: [] },
    })
    await dataSource.query(
      `UPDATE "calendar_log" SET "createdAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 364), recentLog.id],
    )

    // 3. Calendar failures (90d) — full raw URL preserved on kept row
    const oldFailure = await dataSource.getRepository(CalendarFailure).save({
      url: "https://ade.example.edu/cal.ics?resources=123&token=abc",
      error: "timeout",
    })
    await dataSource.query(
      `UPDATE "calendar_failure" SET "createdAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 91), oldFailure.id],
    )
    const recentFailure = await dataSource.getRepository(CalendarFailure).save({
      url: "https://ade.example.edu/cal.ics?resources=456&token=xyz",
      error: "500",
    })
    await dataSource.query(
      `UPDATE "calendar_failure" SET "createdAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 89), recentFailure.id],
    )

    // 4. Migration reports (180d)
    const makeReport = (reportId: string) => ({
      reportId,
      schemaVersion: 1,
      platform: "ios" as const,
      targetAppVersion: "4.0.0",
      targetBuild: "1",
      osMajorVersion: 18,
      startedAt: NOW.toISOString(),
      completedAt: NOW.toISOString(),
      durationMs: 100,
      attemptCount: 1,
      outcome: "success" as const,
      reason: "ok",
      datasets: {},
      errors: [],
      examplesTruncated: false,
      calendarIds: [activeCalendar.id],
      calendarIdsTruncated: false,
    })
    const oldReportId = uuid()
    const recentReportId = uuid()
    await dataSource
      .getRepository(MigrationReport)
      .save([makeReport(oldReportId), makeReport(recentReportId)])
    await dataSource.query(
      `UPDATE "migration_report" SET "receivedAt" = $1 WHERE "reportId" = $2`,
      [subDays(NOW, 181), oldReportId],
    )
    await dataSource.query(
      `UPDATE "migration_report" SET "receivedAt" = $1 WHERE "reportId" = $2`,
      [subDays(NOW, 179), recentReportId],
    )

    // 5. Stale notification subscriptions (90d unrefreshed, including legacy abandoned rows)
    const staleInactiveSub = await notificationSubscriptionFactory()
      .withCalendars([activeCalendar])
      .create({ isActive: false })
    await dataSource.query(
      `UPDATE "notification_subscription" SET "updatedAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 91), staleInactiveSub.id],
    )
    const staleOrphanSub = await notificationSubscriptionFactory()
      .withCalendars([])
      .create({ isActive: true })
    await dataSource.query(
      `UPDATE "notification_subscription" SET "updatedAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 91), staleOrphanSub.id],
    )
    const abandonedActiveSub = await notificationSubscriptionFactory()
      .withCalendars([activeCalendar])
      .create({ isActive: true })
    await dataSource.query(
      `UPDATE "notification_subscription" SET "updatedAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 120), abandonedActiveSub.id],
    )
    const recentActiveSub = await notificationSubscriptionFactory()
      .withCalendars([activeCalendar])
      .create({ isActive: true })
    await dataSource.query(
      `UPDATE "notification_subscription" SET "updatedAt" = $1 WHERE "id" = $2`,
      [subDays(NOW, 10), recentActiveSub.id],
    )

    // 6. Revoked FCM token fences (1d)
    await dataSource.query(
      `INSERT INTO "revoked_fcm_token" ("tokenHash", "revokedGeneration", "revokedAt")
       VALUES ($1, 1, $2), ($3, 2, $4)`,
      ["a".repeat(64), subDays(NOW, 2), "b".repeat(64), subDays(NOW, 0)],
    )

    const results = await service.runAll({ now: NOW })
    const byName = Object.fromEntries(
      results.map((r) => [r.policy, r.deletedRows]),
    )

    expect(byName).toEqual({
      inactive_calendars: 2,
      calendar_logs: 1,
      calendar_failures: 1,
      migration_reports: 1,
      stale_notification_subscriptions: 3,
      revoked_fcm_tokens: 1,
    })

    // Verify survivors & cascades
    expect(
      await dataSource
        .getRepository(Calendar)
        .find({ withDeleted: true, select: { id: true } }),
    ).toEqual([{ id: activeCalendar.id }])
    expect(await dataSource.getRepository(CalendarContent).count()).toBe(1)
    expect(await dataSource.getRepository(CalendarSubject).count()).toBe(1)

    expect(
      await dataSource
        .getRepository(CalendarLog)
        .find({ select: { id: true } }),
    ).toEqual([{ id: recentLog.id }])

    const survivingFailures = await dataSource
      .getRepository(CalendarFailure)
      .find()
    expect(survivingFailures).toHaveLength(1)
    expect(survivingFailures[0].id).toBe(recentFailure.id)
    expect(survivingFailures[0].url).toBe(
      "https://ade.example.edu/cal.ics?resources=456&token=xyz",
    )

    expect(
      await dataSource
        .getRepository(MigrationReport)
        .find({ select: { reportId: true } }),
    ).toEqual([{ reportId: recentReportId }])

    const survivingSubs = await dataSource
      .getRepository(NotificationSubscription)
      .find({ select: { id: true } })
    expect(survivingSubs.map((s) => s.id)).toEqual([recentActiveSub.id])
    expect(await dataSource.getRepository(FcmNotificationChannel).count()).toBe(
      1,
    )
    const remainingRevoked: { tokenHash: string }[] = await dataSource.query(
      `SELECT "tokenHash" FROM "revoked_fcm_token"`,
    )
    expect(remainingRevoked).toEqual([{ tokenHash: "b".repeat(64) }])
  })

  it("keeps an unused calendar while an account holds it, not once it is removed", async () => {
    const [held, removed, , softDeleted] = await calendarFactory().createList(
      4,
      {
        lastAccessedAt: subDays(NOW, 400),
      },
    )
    const removedInUse = await calendarFactory().create({
      lastAccessedAt: subDays(NOW, 1),
    })
    const calendars = dataSource.getRepository(Calendar)
    await calendars.softDelete(softDeleted.id)
    const account = await dataSource.getRepository(Account).save({
      issuer: "https://login.example.test",
      subject: "alice",
    })
    const links = dataSource.getRepository(AccountCalendar)
    await links.save(
      [held, removed, removedInUse].map(({ id }, index) => ({
        accountId: account.id,
        subscriptionId: `calendar-${index}`,
        calendarId: id,
        addressKey: `address-${index}`,
        deletedAt: id === held.id ? null : subDays(NOW, 3),
      })),
    )
    const deletedBy = async (options = {}) => {
      const results = await service.runAll({ now: NOW, ...options })
      return results.find(({ policy }) => policy === "inactive_calendars")!
        .deletedRows
    }

    // The held one does not fill the batches.
    expect(await deletedBy({ batchSize: 1 })).toBe(3)
    const left = await calendars.find({ withDeleted: true })
    expect(left.map(({ id }) => id).sort()).toEqual(
      [held.id, removedInUse.id].sort(),
    )
    // An ended link goes with its calendar. Support can still use the other one.
    const kept = await links.find({ order: { subscriptionId: "ASC" } })
    expect(kept).toMatchObject([
      { calendarId: held.id, deletedAt: null },
      { calendarId: removedInUse.id, deletedAt: subDays(NOW, 3) },
    ])

    // Without the account, it is like any other.
    await dataSource.getRepository(Account).delete(account.id)
    expect(await links.count()).toBe(0)
    expect(await deletedBy()).toBe(1)
  })

  it("skips a calendar concurrently locked and refreshed by another transaction", async () => {
    const calendar = await calendarFactory().create({
      lastAccessedAt: subDays(NOW, 400),
    })

    const concurrentRunner = dataSource.createQueryRunner()
    await concurrentRunner.connect()
    await concurrentRunner.startTransaction()
    try {
      // Simulate a concurrent sync updating lastAccessedAt on the expired calendar
      await concurrentRunner.query(
        `UPDATE "calendar" SET "lastAccessedAt" = $1 WHERE "id" = $2`,
        [NOW, calendar.id],
      )

      // Retention runs while the sync transaction holds the row lock
      const results = await service.runAll({ now: NOW })
      const calResult = results.find((r) => r.policy === "inactive_calendars")!
      expect(calResult.deletedRows).toBe(0)

      await concurrentRunner.commitTransaction()
    } finally {
      if (concurrentRunner.isTransactionActive) {
        await concurrentRunner.rollbackTransaction()
      }
      await concurrentRunner.release()
    }

    // Calendar survived and now holds the refreshed lastAccessedAt
    const surviving = await dataSource
      .getRepository(Calendar)
      .findOneBy({ id: calendar.id })
    expect(surviving).not.toBeNull()
    expect(surviving?.lastAccessedAt?.toISOString()).toBe(NOW.toISOString())
  })

  it("deletes rows across multiple batches and respects maxBatchesPerPolicy", async () => {
    const failures = await dataSource.getRepository(CalendarFailure).save(
      Array.from({ length: 5 }, (_, i) => ({
        url: `https://example.edu/${i}.ics`,
        error: "err",
      })),
    )
    await dataSource.query(
      `UPDATE "calendar_failure" SET "createdAt" = $1 WHERE "id" = ANY($2::uuid[])`,
      [subDays(NOW, 100), failures.map((f) => f.id)],
    )

    // Cap at 2 batches of 2 => deletes 4 of 5, flags hitBatchCap
    const firstPass = await service.runAll({
      now: NOW,
      batchSize: 2,
      maxBatchesPerPolicy: 2,
    })
    const failurePass1 = firstPass.find(
      (r) => r.policy === "calendar_failures",
    )!
    expect(failurePass1.deletedRows).toBe(4)
    expect(failurePass1.batches).toBe(2)
    expect(failurePass1.hitBatchCap).toBe(true)
    expect(await dataSource.getRepository(CalendarFailure).count()).toBe(1)

    // Next pass cleans up the remaining 1
    const secondPass = await service.runAll({
      now: NOW,
      batchSize: 2,
      maxBatchesPerPolicy: 2,
    })
    const failurePass2 = secondPass.find(
      (r) => r.policy === "calendar_failures",
    )!
    expect(failurePass2.deletedRows).toBe(1)
    expect(failurePass2.hitBatchCap).toBe(false)
    expect(await dataSource.getRepository(CalendarFailure).count()).toBe(0)
  })
})
