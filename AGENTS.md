# TimeCalendar

One pnpm workspace: `web/` (TanStack Start web app), `design/` (its design
system), `client-core/` (the rules web and mobile share), `server/` (NestJS API),
`mobile/` (Expo app), `openapi/` (generated API clients), `keycloak-theme/` (the
sign-in pages and emails) and `app/` (legacy Flutter app).

## Running the dev environment

Before running the app, read and follow `.claude/rules/worker-env.md`.

```sh
pnpm worker up      # start this checkout's env and print its URLs
pnpm worker status  # print the running env
pnpm worker down    # stop it
```

`pnpm worker up` works in any fresh clone or worktree, with nothing else to set
up. It installs dependencies, builds the API client types, creates a database of
its own on the shared Postgres, migrates and seeds it, and gives the backend its
own Redis key prefix for BullMQ. It then starts the NestJS `backend` and the Vite
`frontend` on ports of their own, the frontend on a `*.localhost` origin of its
own. Shared Postgres and Redis come from `server/docker-compose.worker.yml`, on
the same ports as `server/docker-compose.yml`; when that stack already runs,
worker-env uses it. The backend uses a throwaway Firebase key and the local
`feature_flag` table. Configuration lives in `worker.config.mjs`.

It also starts a local login server that every checkout shares (Keycloak, a
mailbox, stand-ins for Google and Apple) and does not wait for it. Students,
tokens for tests and how to leave it out: `server/README.md`.

Mobile work still needs `pnpm run setup:worktree` (it links the Expo and
Firebase secrets from the main checkout and installs the git hooks); see
`mobile/AGENTS.md`.

## Architecture

- `web/` and `design/` follow `@lyrolab/frontend-shared`: read
  `web/node_modules/@lyrolab/frontend-shared/GUIDELINES.md` before changing them.
- `server/` builds on `@lyrolab/nest-shared` (database, Redis, BullMQ queues,
  health): see `server/node_modules/@lyrolab/nest-shared/README.md`.
- `client-core/` holds exam detection, subject keys, limits and the function that
  finds a class again. `web/` and `mobile/` both use it, without a copy of their
  own. Read `client-core/README.md` before changing a rule.
- `web/` reaches the API through `@timecalendar/api-client`
  (`openapi/javascript`), generated from the server's OpenAPI document.

## Visible texts

No mid dot (U+00B7) and no em dash (U+2014) in a text a person can see: separate
data with two lines, two columns, a gap or a real sentence, never with another
separator. `node ci/check-visible-text.mjs` checks it, on every PR too.

## Commands

Run from the repository root:

| Command                | What it runs                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `pnpm typecheck`       | TypeScript over server, design, client-core, web and the theme |
| `pnpm lint:check`      | oxlint over the same packages                                  |
| `pnpm format:check`    | oxfmt over the same packages                                   |
| `pnpm test`            | test suites of the same packages                               |
| `pnpm web:test`        | web unit tests (Vitest)                                        |
| `pnpm web:e2e:account` | website and real server together, needs `pnpm worker up`       |
| `pnpm storybook`       | Storybook for web and design on port 6006                      |
| `pnpm test-storybook`  | Storybook interaction tests (needs `pnpm storybook` running)   |
