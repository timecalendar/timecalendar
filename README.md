# TimeCalendar

## Development setup

### Docker

To start working on TimeCalendar, you must first [install Docker](https://docs.docker.com/get-docker/).

Once Docker is installed, start the dev-env services (Postgres, Redis, and an
nginx TLS proxy) in the background from the repository root:

```bash
bin/server-compose.sh up -d
```

The wrapper keeps the main checkout's historical `server` Compose project and
gives each worktree its own project, network, containers, and named volumes. The
default URLs remain `https://api.timecalendar.host:1443`, Postgres on
`localhost:37291`, Redis on `127.0.0.1:37292`, and the separately started NestJS
server on `http://localhost:3005`. The self-signed TLS certificate the proxy
serves is generated on first use by `ci/certificates/ensure-certificates.sh` and
is not committed.

Choose unoccupied host ports for another worktree with shell-scoped overrides:

```bash
TIMECALENDAR_TLS_PORT=24443 TIMECALENDAR_POSTGRES_PORT=47291 \
  TIMECALENDAR_REDIS_PORT=47292 bin/server-compose.sh up -d
```

Server tests do not need nginx. Start only their dependencies:

```bash
bin/server-compose.sh up -d postgres redis
```

With alternate ports, pass the same ports to the test command:

```bash
TIMECALENDAR_POSTGRES_PORT=47291 TIMECALENDAR_REDIS_PORT=47292 \
  bin/server-compose.sh up -d postgres redis
cd server
DATABASE_URL=postgres://postgres@localhost:47291/timecalendar_test \
  REDIS_URL=redis://127.0.0.1:47292 pnpm run test
```

`pnpm run generate:openapi`, in `server/`, needs none of them.

### Node.js

TimeCalendar is written in TypeScript and runs with Node.js. [Install Node.js](https://nodejs.org/en/) on your environment.

The repository is one [pnpm](https://pnpm.io/) workspace (`web`, `design`,
`client-core`, `server`, `mobile`, `keycloak-theme`, `openapi/javascript`,
`openapi/scripts`) with a single root `pnpm-lock.yaml`. Enable the pinned pnpm
with Corepack (`corepack enable`), then install every app's dependencies from
the repository root:

```bash
pnpm install
```

The workspace uses pnpm's global virtual store (`virtualStoreType: global`), so
`node_modules` links into one machine-wide store and a new worktree installs in
seconds.

### Init your environment

Copy the file `server/.env.sample` to a new file named `server/.env`. In
development most values already have sensible defaults (see
`server/src/config/environments/development.ts`), so this file only needs
`NODE_ENV=development`.

### Isolated web + backend env (`pnpm worker up`)

In any clone or worktree, one command starts the web app and the API on ports
of their own, against a database and Redis key prefix of their own:

```bash
pnpm worker up      # prints the backend URL and the frontend's browser origin
pnpm worker status
pnpm worker down
```

It runs on [`@lyrolab/worker-env`](https://www.npmjs.com/package/@lyrolab/worker-env),
configured in `worker.config.mjs`. It installs dependencies, builds the API
client types, starts Postgres and Redis from `server/docker-compose.worker.yml`
when nothing serves ports `37291`/`37292` yet, and the local login server
([server/README.md](server/README.md)). It then creates, migrates and seeds a
fresh database for the env. It needs no `server/.env`, `web/.env.local` or
Firebase key. Logs and state live in `.worker/`. The env stops on its own after
30 minutes without connections, and `pnpm worker down` drops its database and
Redis keys.

### Working in a git worktree

`pnpm worker up` covers web and server work in a worktree. For mobile work,
or to run the server with your own `server/.env`, set the worktree up as below.

A `git worktree` only checks out tracked files, so the gitignored files a working
checkout needs — `server/.env`, `web/.env.local`, the Firebase key, the generated
husky helper `.husky/_/`, and `node_modules` — are all absent in a fresh worktree
(no pre-commit hook runs there at all, silently). Run this first in every
new worktree to symlink the shared secrets from your main checkout and install
dependencies:

```bash
pnpm run setup:worktree
```

It is idempotent and a no-op in the main checkout.

### Firebase

TimeCalendar uses Firebase to send push notifications and save application settings. You can either use the private development Firebase account or create your own.

**Create your own service account key**

On the [Firebase Console](https://console.firebase.google.com/), create your own application. Go into your Project settings > Your apps and create a web application. Then, go in the Service accounts tab, and click on "Generate new private key", it will download a file. Copy it into `server/config/serviceAccountKey.json`.

You also need to create a Firestore Database. In the left bar, click on Firestore Database, then on "Create database". Select "Start in test mode", then "Next". Select any region for the Firestore location (you can select the nearest, eur3), then click on "Enable".

### Start the server

To start the server, run the following command:

```bash
cd server && pnpm run dev
```

## Mobile app

The React Native (Expo) app lives in [`mobile/`](./mobile) — see the
[mobile README](./mobile/README.md) for the toolchain (Node 24, JDK 17, Android
SDK, Xcode), the dev-client build, and how to point a physical device at the
server started above on `:3005`. It installs with the rest of the workspace
(`pnpm install` at the root).

The legacy Flutter app lives in [`app/`](./app). To run it against this local
dev env (e.g. on an iOS simulator), first run `pnpm run setup` to wire up the
`/etc/hosts` entries, `web/.env.local`, and the simulator's trusted dev cert
(the cert step is macOS-only; the hosts step needs sudo — a physical Android
device needs neither, it reaches the server over `adb reverse`), then follow the
[app README](./app/README.md).

## Tests

To run tests:

```bash
cd server && pnpm run test
```

## Migrations

Run all commands in the `server` folder.

Migrations do not run automatically in development (`RUN_MIGRATIONS=false`), so
run them manually after starting the Docker stack and before starting the server.

**Create a migration**

```
pnpm run db:generate
```

**Run migrations**

```
pnpm run db:migrate
```

## Seed data

The dev database starts empty (the schools list is empty until seeded). Load the
fixture data (schools, school groups) from the `server` folder:

```
pnpm run db:seed
```

Use `pnpm run db:init` to drop the database, re-run migrations, and reseed from
scratch.
