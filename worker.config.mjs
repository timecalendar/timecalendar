// `pnpm worker up`: an isolated web + backend dev env for this checkout, on its
// own ports, browser origin, Postgres database and Redis key prefix. See
// .claude/rules/worker-env.md and node_modules/@lyrolab/worker-env/README.md.

const postgresPort = process.env.TIMECALENDAR_POSTGRES_PORT ?? "37291"
const redisPort = process.env.TIMECALENDAR_REDIS_PORT ?? "37292"
const keycloakUrl = `http://localhost:${process.env.TIMECALENDAR_KEYCLOAK_PORT ?? "37293"}`
const issuer = `${keycloakUrl}/realms/timecalendar`

// The login server is a profile of the shared compose file. A checkout without
// these lines never starts it, and `TIMECALENDAR_LOGIN=off` leaves it out.
if (process.env.TIMECALENDAR_LOGIN !== "off")
  process.env.COMPOSE_PROFILES = "login"

export default {
  name: "timecalendar",
  install: ["pnpm install --frozen-lockfile --prefer-offline"],
  // Postgres, Redis and the login server. worker-env starts only what nobody
  // serves: when server/docker-compose.yml already serves Postgres and Redis,
  // it leaves them alone and starts the login server beside them.
  stack: { compose: "server/docker-compose.worker.yml" },
  resources: {
    db: {
      type: "postgres",
      url: `postgres://postgres@localhost:${postgresPort}`,
    },
    cache: { type: "redis", url: `redis://localhost:${redisPort}` },
  },
  setup: [
    // The web app imports the API client's compiled types and code.
    {
      command: "pnpm",
      args: ["--filter", "@timecalendar/api-client", "run", "tsc"],
    },
    // The server reads a Firebase service-account key at boot. A throwaway one
    // keeps every env off the real Firebase project.
    "test -f .worker/firebase-service-account.json || bash ci/generate-dummy-firebase-key.sh .worker/firebase-service-account.json",
    // Each env starts on a new, empty database: migrate it, then load the
    // fixtures (schools, universities, feature flags).
    {
      command: "pnpm",
      args: ["run", "db:init"],
      cwd: "server",
      env: { NODE_ENV: "development", DATABASE_URL: "${db.url}" },
    },
  ],
  services: {
    backend: {
      cwd: "server",
      command: "node_modules/.bin/nest",
      args: ["start", "--watch", "--preserveWatchOutput"],
      env: {
        NODE_ENV: "development",
        PORT: "${port}",
        DATABASE_URL: "${db.url}",
        RUN_MIGRATIONS: "false",
        REDIS_URL: "${cache.url}",
        // BullMQ key prefix: this env's queues and jobs stay apart from every
        // other env on the shared Redis.
        REDIS_KEY_PREFIX: "${cache.prefix}",
        CLIENT_URL: "${frontend.origin}",
        // Relative to server/.
        SERVICE_ACCOUNT_KEY_PATH: "../.worker/firebase-service-account.json",
        SYNC_CALENDARS_CRON: "",
        OTEL_ENABLED: "false",
        // Feature flags come from this env's feature_flag table, never from a
        // Flipt server a server/.env may name.
        FLIPT_URL: "",
        OIDC_ISSUER: issuer,
        OIDC_AUDIENCE: "app",
        OIDC_CLIENTS: "app,timecalendar-mobile",
        // Accounts are on in local work only.
        ACCOUNT_SWITCHES_DEFAULT: "true",
        KEYCLOAK_ADMIN_URL: keycloakUrl,
        KEYCLOAK_ADMIN_CLIENT_ID: "account-deletion",
        // Public, and only for the local login server.
        KEYCLOAK_ADMIN_CLIENT_SECRET: "timecalendar-local-deletion-secret",
        ACCOUNT_DELETION_CRON: "* * * * *",
        // The login server is shared by every checkout: a database that does
        // not know their accounts must never erase their logins.
        UNUSED_LOGINS_CRON: "",
      },
      health: "/health",
    },
    frontend: {
      cwd: "web",
      command: "node_modules/.bin/vite",
      args: ["dev", "--host", "127.0.0.1", "--port", "${port}", "--strictPort"],
      env: {
        VITE_BACKEND_URL: "${backend.url}",
        VITE_FRONTEND_URL: "${frontend.origin}",
        OIDC_ISSUER: issuer,
        OIDC_CLIENT_ID: "app",
        // Throwaway values, for the local login server and this env's sessions.
        OIDC_CLIENT_SECRET: "timecalendar-local-web-secret",
        WEB_SESSION_KEY: Buffer.alloc(32, "timecalendar-local").toString(
          "base64",
        ),
        REDIS_URL: "${cache.url}",
        REDIS_KEY_PREFIX: "${cache.prefix}",
        // The website offers an account in local work only.
        VITE_ACCOUNT_SIGN_IN: "on",
      },
      health: "/",
      browser: true,
    },
  },
}
