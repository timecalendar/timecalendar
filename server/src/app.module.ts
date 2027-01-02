import { SharedHealthModule } from "@lyrolab/nest-shared/health"
import { SharedQueueModule } from "@lyrolab/nest-shared/queue"
import { Module } from "@nestjs/common"
import { ConfigModule, ConfigService } from "@nestjs/config"
import { TypeOrmModule } from "@nestjs/typeorm"
import { BullMQOtel } from "bullmq-otel"
import { COMMON_IMPORTS } from "common-imports"
import {
  DATABASE_POOL_CONNECTION_TIMEOUT_MS,
  DATABASE_POOL_MAX,
  NODE_ENV,
  QUEUE_CONCURRENCY,
} from "config/constants"
import { QUEUE_DEFINITIONS } from "config/queues"
import { dataSourceOptions } from "data-source"
import { CalendarLogModule } from "modules/calendar-log/calendar-log.module"
import { CalendarSyncModule } from "modules/calendar-sync/calendar-sync.module"
import { ContactModule } from "modules/contact/contact.module"
import { FetchModule } from "modules/fetch/fetch.module"
import { FirebaseModule } from "modules/firebase/firebase.module"
import { JobRunModule } from "modules/job-run/job-run.module"
import { MailerModule } from "modules/mailer/mailer.module"
import { NotifierModule } from "modules/notifier/notifier.module"
import { SchoolGroupModule } from "modules/school-group/school-group.module"
import { SchoolModule } from "modules/school/school.module"
import { NotificationPipelineModule } from "modules/notification-pipeline/notification-pipeline.module"
import { NotificationSubscriptionModule } from "modules/notification-subscription/notification-subscription.module"
import { FeatureFlagModule } from "modules/feature-flag/feature-flag.module"
import { ObservabilityLifecycleService } from "config/observability/observability-lifecycle.service"
import { LivenessController } from "health/liveness.controller"
import { E2eIcalFixtureController } from "e2e/e2e-ical-fixture.controller"
import { testFeedModules } from "e2e/test-feed/test-feed.module"
import { ExportGuideModule } from "modules/export-guide/export-guide.module"
import { MigrationReportModule } from "modules/migration-report/migration-report.module"
import { DataRetentionModule } from "modules/data-retention/data-retention.module"
import { AccountModule } from "modules/account/account.module"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import { SyncModule } from "modules/sync/sync.module"

export const e2eFixtureControllers = (
  environment: string = NODE_ENV,
): (typeof E2eIcalFixtureController)[] =>
  environment === "test" ? [E2eIcalFixtureController] : []

@Module({
  imports: [
    ...COMMON_IMPORTS,
    // Runtime database connection over DATABASE_URL. Entities/migrations globs
    // mirror data-source.ts (the TypeORM CLI's source), so the runtime app and
    // the migration CLI stay aligned. synchronize:false — schema changes flow
    // through migrations (RUN_MIGRATIONS on boot in main.ts), never auto-sync.
    // Configured via TypeOrmModule.forRootAsync directly (same options as
    // SharedDatabaseModule.forRoot) so pg.Pool `max` is configurable via
    // DATABASE_POOL_MAX (defaulting to 10 to fit the shared Postgres cluster
    // capacity) and `connectionTimeoutMillis` bounds pool acquisition wait.
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: "postgres",
        url: configService.get<string>("DATABASE_URL"),
        entities: dataSourceOptions.entities as string[],
        migrations: dataSourceOptions.migrations as string[],
        synchronize: false,
        autoLoadEntities: true,
        extra: {
          max: DATABASE_POOL_MAX,
          connectionTimeoutMillis: DATABASE_POOL_CONNECTION_TIMEOUT_MS,
        },
      }),
    }),
    // Runtime-only (design D1): the module instantiates one worker per queue at
    // init, so it must not be mounted in jest test modules (no Redis, no cron
    // scheduler writes) — tests get a no-op QueueService stub instead.
    SharedQueueModule.forRoot({
      controller: false,
      concurrency: QUEUE_CONCURRENCY,
      queues: QUEUE_DEFINITIONS,
      telemetry: new BullMQOtel({ tracerName: "timecalendar-server" }),
    }),
    FirebaseModule,
    NotifierModule,
    MailerModule,
    FetchModule,
    SchoolModule,
    CalendarLogModule,
    CalendarSyncModule,
    JobRunModule,
    SchoolGroupModule,
    ContactModule,
    SharedHealthModule,
    NotificationPipelineModule,
    NotificationSubscriptionModule,
    FeatureFlagModule,
    ExportGuideModule,
    MigrationReportModule,
    DataRetentionModule,
    AccountModule,
    ClientConfigurationModule,
    SyncModule,
    ...testFeedModules(),
  ],
  controllers: [LivenessController, ...e2eFixtureControllers()],
  providers: [ObservabilityLifecycleService],
  exports: [],
})
export class AppModule {}
