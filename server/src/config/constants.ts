import { developmentEnvVariables } from "config/environments/development"
import { testEnvVariables } from "config/environments/test"

type Environment = "development" | "test" | "production"

const isEnvTrue = (value?: string) =>
  Boolean(value && (value === "1" || value === "true"))

export const NODE_ENV: Environment = (process.env.NODE_ENV ??
  "development") as Environment

const env: Record<string, string | undefined> = {
  ...(NODE_ENV === "development" ? developmentEnvVariables : {}),
  ...(NODE_ENV === "test" ? testEnvVariables : {}),
  ...process.env,
}

// nest-shared reads connection strings straight from `process.env` —
// `SharedDatabaseModule.forRoot` via `ConfigService.get("DATABASE_URL")`, and
// `setupTestDatabase()` via `process.env.DATABASE_URL` directly. TimeCalendar's
// per-environment defaults (development.ts / test.ts) only live in this merged
// `env` object, so mirror them back into `process.env` for any key the real
// environment hasn't already set (real env always wins — `...process.env` above
// is last in the spread). This is the single bridge that lets the local/CI Jest
// run and `npm run dev` resolve `DATABASE_URL` without exporting it by hand.
for (const [key, value] of Object.entries(env)) {
  if (process.env[key] === undefined && value !== undefined) {
    process.env[key] = String(value)
  }
}

export const APP_STAGE = env.APP_STAGE ?? "development"
export const PORT = +(env.PORT ?? 80)
export const CLIENT_URL = env.CLIENT_URL ?? ""

const parsePositiveInt = (value: string | undefined, fallback: number) => {
  if (value === undefined || value.trim() === "") return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export const QUEUE_CONCURRENCY = +(env.QUEUE_CONCURRENCY ?? 100)
export const SYNC_QUEUE_CONCURRENCY = +(env.SYNC_QUEUE_CONCURRENCY ?? 10)
export const NOTIFICATIONS_QUEUE_CONCURRENCY = parsePositiveInt(
  env.NOTIFICATIONS_QUEUE_CONCURRENCY,
  50,
)

/**
 * Cron pattern driving the background calendar-sync fan-out, or "" to run no
 * background sync at all. Empty is the default *on purpose*: the fan-out talks
 * to third-party university servers, so an environment has to opt in rather
 * than inherit it. On-access sync is unaffected either way.
 *
 * Production is deliberately empty until mid-September 2026 — university
 * timetables are still churning at the rentrée, so background re-syncs mostly
 * push noise to students. Re-enabling is a values.yaml change, not a release.
 */
export const SYNC_CALENDARS_CRON = env.SYNC_CALENDARS_CRON ?? ""

/**
 * Starts the phones that can refresh in the background: `content-available` on
 * the alerts about the timetable, and one message a day that shows nothing.
 */
export const BACKGROUND_REFRESH_ENABLED = isEnvTrue(
  env.BACKGROUND_REFRESH_ENABLED,
)

/**
 * Daily cron driving the unified data-retention cleanup job (03:00 UTC by
 * default; empty in test env or when explicitly set to "" to disable).
 */
export const DATA_RETENTION_CRON =
  env.DATA_RETENTION_CRON ?? (NODE_ENV === "test" ? "" : "0 3 * * *")

export const RETENTION_INACTIVE_CALENDARS_DAYS = parsePositiveInt(
  env.RETENTION_INACTIVE_CALENDARS_DAYS,
  365,
)
export const RETENTION_CALENDAR_LOGS_DAYS = parsePositiveInt(
  env.RETENTION_CALENDAR_LOGS_DAYS,
  365,
)
export const RETENTION_CALENDAR_FAILURES_DAYS = parsePositiveInt(
  env.RETENTION_CALENDAR_FAILURES_DAYS,
  90,
)
export const RETENTION_MIGRATION_REPORTS_DAYS = parsePositiveInt(
  env.RETENTION_MIGRATION_REPORTS_DAYS,
  180,
)
export const RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS = parsePositiveInt(
  env.RETENTION_STALE_NOTIFICATION_SUBSCRIPTIONS_DAYS,
  90,
)
export const RETENTION_REVOKED_FCM_TOKENS_DAYS = parsePositiveInt(
  env.RETENTION_REVOKED_FCM_TOKENS_DAYS,
  1,
)
/** The two of the daily cleanup of the sync, which runs at SYNC_CLEANUP_CRON. */
export const RETENTION_DELETED_ITEM_TEXTS_DAYS = parsePositiveInt(
  env.RETENTION_DELETED_ITEM_TEXTS_DAYS,
  30,
)
export const RETENTION_ACCEPTED_CHANGES_DAYS = parsePositiveInt(
  env.RETENTION_ACCEPTED_CHANGES_DAYS,
  180,
)

export const SMTP_URL = env.SMTP_URL ?? ""
export const SMTP_FROM = env.SMTP_FROM ?? ""
export const SERVICE_ACCOUNT_KEY_PATH =
  env.SERVICE_ACCOUNT_KEY_PATH ?? "./config/serviceAccountKey.json"

export const REDIS_QUEUE_NAME = env.REDIS_QUEUE ?? "timecalendar-notifier"
export const REDIS_URL = env.REDIS_URL ?? ""

export const API_USERNAME = env.API_USERNAME ?? ""
export const API_TOKEN = env.API_TOKEN ?? ""

export const DATABASE_URL = env.DATABASE_URL ?? ""
export const DATABASE_LOGGING = isEnvTrue(env.DATABASE_LOGGING)
// Retains pg's default (10) so prod + preprod replicas stay within the shared
// 97-connection PostgreSQL cluster capacity across all databases; raise via
// DATABASE_POOL_MAX only when the cluster budget allows it.
export const DATABASE_POOL_MAX = parsePositiveInt(env.DATABASE_POOL_MAX, 10)
export const DATABASE_POOL_CONNECTION_TIMEOUT_MS = parsePositiveInt(
  env.DATABASE_POOL_CONNECTION_TIMEOUT_MS,
  10_000,
)

export const RUN_MIGRATIONS = isEnvTrue(env.RUN_MIGRATIONS)
export const S3_PUBLIC_BUCKET_CLIENT_URL = env.S3_PUBLIC_BUCKET_CLIENT_URL ?? ""

export const WTF_DEBUG = isEnvTrue(env.WTF_DEBUG)

/**
 * Secret. The full incoming-webhook URL of the feedback board (Board settings →
 * Incoming webhook). The token in its path is the credential, so it belongs in
 * timecalendar-env-secret, never in the ConfigMap or logs.
 * Without a valid URL the server logs the error at boot and answers every
 * `POST /contact` submission with 503 — see
 * modules/contact/providers/create-feedback-provider.ts.
 */
export const COTTO_FEEDBACK_WEBHOOK_URL = env.COTTO_FEEDBACK_WEBHOOK_URL ?? ""

export const POITIERS_RELAY_ORIGIN = env.POITIERS_RELAY_ORIGIN ?? ""
export const EGRESS_RELAY_CLIENT_ID = env.EGRESS_RELAY_CLIENT_ID ?? ""
export const EGRESS_RELAY_CLIENT_SECRET = env.EGRESS_RELAY_CLIENT_SECRET ?? ""

export const OTEL_ENABLED = isEnvTrue(env.OTEL_ENABLED)

// Feature flags (Flipt, the company flag server). With all three set, flags are
// evaluated by Flipt; with any of them unset or empty, by the local
// `feature_flag` table. See modules/feature-flag/README.md. Tests always use
// the table: a server/.env pointing at Flipt must not reach Jest (whatever
// NODE_ENV a shell exported) or CI e2e.
const fliptEnv: Record<string, string | undefined> =
  NODE_ENV === "test" || process.env.JEST_WORKER_ID !== undefined ? {} : env
export const FLIPT_URL = fliptEnv.FLIPT_URL ?? ""
export const FLIPT_ENVIRONMENT = fliptEnv.FLIPT_ENVIRONMENT ?? ""
export const FLIPT_TOKEN = fliptEnv.FLIPT_TOKEN ?? ""

export const OPENAI_API_KEY = env.OPENAI_API_KEY ?? ""

// Sign-in (server/README.md has the values of each environment). Empty means
// that this environment has no login server. Nothing reads them at boot.
export const OIDC_ISSUER = env.OIDC_ISSUER ?? ""
export const OIDC_AUDIENCE = env.OIDC_AUDIENCE ?? ""
/** Address of Keycloak itself, without a realm: the admin client adds the path. */
export const KEYCLOAK_ADMIN_URL = env.KEYCLOAK_ADMIN_URL ?? ""

// Accounts and sync. Every other setting they need, named once: empty means absent,
// and what depends on it stays safely off. See modules/account/README.md.

/** Decides a switch, "Répéter" too, that has no row in `feature_flag`. Absent: off. */
export const ACCOUNT_SWITCHES_DEFAULT = isEnvTrue(env.ACCOUNT_SWITCHES_DEFAULT)

/** The apps a person signs in with, separated by commas (`azp`). */
export const OIDC_CLIENTS = env.OIDC_CLIENTS ?? ""

export const KEYCLOAK_ADMIN_CLIENT_ID = env.KEYCLOAK_ADMIN_CLIENT_ID ?? ""
/** Secret. */
export const KEYCLOAK_ADMIN_CLIENT_SECRET =
  env.KEYCLOAK_ADMIN_CLIENT_SECRET ?? ""

/** The Services ID of "Sign in with Apple". */
export const APPLE_SIGN_IN_CLIENT_ID = env.APPLE_SIGN_IN_CLIENT_ID ?? ""
/** Secret. `TEAM:KEY_ID:KEY`, the key being the base64 of the .p8 file in one line. */
export const APPLE_SIGN_IN_KEY = env.APPLE_SIGN_IN_KEY ?? ""

/** Secret. Hashes the person in a deletion record. */
export const ACCOUNT_DELETION_HASH_KEY = env.ACCOUNT_DELETION_HASH_KEY ?? ""
/**
 * Secret. The bucket of the deletion records and its own key, never those of the
 * backups:
 * `https://KEY_ID:SECRET@HOST/BUCKET/PREFIX?region=REGION`.
 */
export const DELETION_RECORD_S3_URL = env.DELETION_RECORD_S3_URL ?? ""
/**
 * Ids at the login server, separated by commas, of the logins the two cleanings
 * leave alone: the store reviewers. Never an address.
 */
export const ACCOUNT_KEPT_LOGINS = env.ACCOUNT_KEPT_LOGINS ?? ""

/** Secret. The mail about an unused account leaves from its own sender. */
export const ACCOUNT_SMTP_URL = env.ACCOUNT_SMTP_URL ?? ""
export const ACCOUNT_SMTP_FROM = env.ACCOUNT_SMTP_FROM ?? ""

/** An account nobody used for this long is deleted, after an email. */
export const RETENTION_UNUSED_ACCOUNT_MONTHS = parsePositiveInt(
  env.RETENTION_UNUSED_ACCOUNT_MONTHS,
  24,
)
/** The email is a month before that. The deletion waits this long after it. */
export const RETENTION_UNUSED_ACCOUNT_WARNING_DAYS = parsePositiveInt(
  env.RETENTION_UNUSED_ACCOUNT_WARNING_DAYS,
  30,
)
/** The random id of a deleted account, and the date. */
export const RETENTION_CLOSED_ACCOUNT_DAYS = parsePositiveInt(
  env.RETENTION_CLOSED_ACCOUNT_DAYS,
  400,
)
/** Who a deleted account belonged to, once the login is erased. */
export const RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS = parsePositiveInt(
  env.RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS,
  1,
)
/** A login that never started an account. */
export const RETENTION_UNUSED_LOGINS_DAYS = parsePositiveInt(
  env.RETENTION_UNUSED_LOGINS_DAYS,
  30,
)

/** When each job runs. Empty: never. */
export const ACCOUNT_DELETION_CRON = env.ACCOUNT_DELETION_CRON ?? ""
export const UNUSED_ACCOUNTS_CRON = env.UNUSED_ACCOUNTS_CRON ?? ""
export const UNUSED_LOGINS_CRON = env.UNUSED_LOGINS_CRON ?? ""
export const SYNC_CLEANUP_CRON = env.SYNC_CLEANUP_CRON ?? ""
