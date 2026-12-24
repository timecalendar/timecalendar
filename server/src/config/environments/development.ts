export const developmentEnvVariables = {
  PORT: "3005",
  CLIENT_URL: "https://timecalendar.host",
  DATABASE_URL: "postgres://postgres@localhost:37291/timecalendar",
  RUN_MIGRATIONS: "false",
  SERVICE_ACCOUNT_KEY_PATH: "./config/serviceAccountKey.json",
  SMTP_URL: "smtp://localhost:1025/",
  SMTP_FROM: "TimeCalendar <hello@timecalendar.app>",
  REDIS_QUEUE: "timecalendar-queue-dev",
  REDIS_URL: "redis://127.0.0.1:37292",
  API_USERNAME: "timecalendar",
  API_TOKEN: "timecalendar42",
  S3_PUBLIC_BUCKET_CLIENT_URL:
    "https://timecalendar-dev-public.fra1.digitaloceanspaces.com",
  OPENAI_API_KEY: "",
  // The local login server (server/README.md).
  OIDC_ISSUER: "http://localhost:37293/realms/timecalendar",
  OIDC_AUDIENCE: "app",
  OIDC_CLIENTS: "app,timecalendar-mobile",
  // Accounts are on in local work only.
  ACCOUNT_SWITCHES_DEFAULT: "true",
  KEYCLOAK_ADMIN_URL: "http://localhost:37293",
  KEYCLOAK_ADMIN_CLIENT_ID: "account-deletion",
  // Public, and only for the local login server.
  KEYCLOAK_ADMIN_CLIENT_SECRET: "timecalendar-local-deletion-secret",
  ACCOUNT_DELETION_CRON: "* * * * *",
  // Never `UNUSED_LOGINS_CRON`: every checkout shares that login server.
}
