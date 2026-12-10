# TimeCalendar — Agent & Dev-Environment Handbook

> **Purpose.** This document captures _exactly_ how the current autonomous agent
> (Claude Code, orchestrated by the [Paperclip](#9-paperclip-control-plane-agent-management)
> control plane) develops TimeCalendar on this server: the repo layout, how the
> dev environment is set up and run, git worktree management, the end-to-end test
> harnesses, how changes are committed, and the **plan → apply → simplify → review**
> pipeline that builds features automatically.
>
> It is written so a **future agentic system on a different server** can pick the
> work up cold — replicate the environment, understand the conventions, and keep
> shipping without losing the quality bar.
>
> Everything below was verified against the repository state on **2026-06-14**.
> Where a fact lives in a script or rule file, the path is given so you can re-read
> the source of truth rather than trust this snapshot.

---

## 1. What TimeCalendar is, and the migration in flight

TimeCalendar is a calendar app for students (French university schedules). It has
four code surfaces in one monorepo:

| Path       | Stack                                       | Role                                                                                                                |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `app/`     | **Flutter** (Dart)                          | The **legacy** mobile app, currently in the stores. Under R-5 _bounded maintenance only_ — security/critical fixes. |
| `mobile/`  | **React Native + Expo SDK 56** (TypeScript) | The **new** mobile app actively being built to replace `app/`. This is where most feature work happens.             |
| `server/`  | **NestJS** (TypeScript) + Postgres + Redis  | The backend API. Serves both mobile clients on `:3005`.                                                             |
| `web/`     | **Next.js** (TypeScript)                    | The marketing/web surface.                                                                                          |
| `openapi/` | OpenAPI spec + generated JS client          | `openapi/openapi.json` is the **single committed server↔client contract**.                                          |

**The strategic context:** the project was unmaintained for ~2 years and is being
taken over. The active program is a **Flutter → React Native migration** plus
dependency/maintenance work. The new `mobile/` app is built feature-by-feature
through a rigorous, documented process — that process is the main subject of this
handbook.

### Governing documents (read these to understand _why_, not just _how_)

- **`docs/mobile/architecture-book/`** — the current mobile architecture reference.
  `architecture.md` is the index, `decisions/` retains costly-to-reverse decisions,
  `definition-of-done.md` is the quality gate, and `golden-path.md` guides new features.
  Git holds history; the pages do not maintain a separate changelog.
- **`docs/react-native-migration/`** — the migration program: `00-exploration/migration-approach.md`
  (the governing philosophy: vertical slices, finite-perfection DoD, working rules
  R-1…R-6), `01-roadmap/` (phased step list), `02-foundation-review/`, and `inbox/`
  (handoff notes for irreducibly-human steps — Apple/Google credentials, device
  installs, console registration, manual screen-reader passes).
- **`README.md`** — the human-facing dev-env quickstart (this handbook is the
  agent-facing superset).

---

## 2. Server / host toolchain

This is what must exist on the machine for the dev env and the pipelines to run.

| Tool             | Version / location                                                                                                                                 | Notes                                                                                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**      | `24.13.0` (pinned in `.nvmrc`)                                                                                                                     | one root **pnpm 12** workspace (`web`, `server`, `mobile`, `openapi/javascript`, `openapi/scripts`), one `pnpm-lock.yaml`, `virtualStoreType: global`.                                                                            |
| **Docker**       | required                                                                                                                                           | Runs the dev-env services and is the lifecycle manager for the E2E server stack.                                                                                                                                       |
| **Flutter SDK**  | `3.41.9` stable, installed at **`$HOME/flutter`** (NOT on `PATH`)                                                                                  | Invoke as `$HOME/flutter/bin/flutter`. Only needed for `app/` (legacy) work and the Flutter E2E harness.                                                                                                               |
| **JDK**          | **JDK 21** available (`/usr/lib/jvm/java-21-openjdk-amd64`); native Android mobile builds historically needed **JDK 17** + `ANDROID_HOME` exported | `ANDROID_HOME` is **unset by default** — export it (and the right `JAVA_HOME`) before `expo run:android`/Gradle. Pure `mobile/` CI checks (tsc/lint/jest) do **not** need the native toolchain.                        |
| **Maestro**      | 2.8.0 on `PATH` for mobile E2E                                                                                                                     | Install with `export MAESTRO_VERSION=2.8.0`, then `curl -fsSL https://get.maestro.mobile.dev \| bash`; add `$HOME/.maestro/bin` to `PATH` and verify with `maestro --version`. JVM-based, needs a JDK.                 |
| **gh CLI**       | authenticated as **`paperclip-timecalendar[bot]`** via `GH_TOKEN`                                                                                  | The remote is HTTPS — `https://github.com/timecalendar/timecalendar.git`; no SSH, no host alias. The per-run token is a GitHub App installation token — see the delivery-identity subsection below.                    |
| **Git identity** | `paperclip-timecalendar[bot] <325604666+paperclip-timecalendar[bot]@users.noreply.github.com>`                                                     | Set **repo-locally** in `.git/config` and inherited by every worktree. The host's global git identity is a different, unrelated value that this overrides — never read the global config to confirm who you commit as. |

### GitHub delivery identity: the **Paperclip GitHub App**

A Paperclip run reaches GitHub as a company-owned **GitHub App installation**, and
GitHub attributes every push, pull request, review and merge to
**`paperclip-timecalendar[bot]`**. There is no human account anywhere in the path.

Each run is issued its own short-lived (**~1 hour**) installation token, scoped to
this repository alone. It arrives as `GH_TOKEN`, `GITHUB_TOKEN` and
`PAPERCLIP_GIT_TOKEN` — one value under three names — together with a
**process-scoped** git credential helper passed through `GIT_CONFIG_COUNT` /
`GIT_CONFIG_KEY_*`. Nothing is written to `~/.gitconfig` or to `gh` config, and there
is no setup step: ordinary `git push` and `gh` commands already use it.

**Never** run `gh auth login`, **never** run `gh auth switch`, and never set a
personal git identity in a worktree. Each moves the run off the installation token it
was issued, and there is no way back.

Two readouts look like faults and are not:

- **`gh auth status` prints `Git operations protocol: ssh`** under the bot entry, and may
  list other stored accounts marked `Active account: false`. The protocol line is read
  from `gh`'s own config; it does not describe the remote (HTTPS) and does not affect
  how pushes authenticate. Any stored account is inactive and must stay that way.
- **`gh api /user` returns `403 Resource not accessible by integration`.** An
  installation token authenticates as an installation, not as a user, so there is no
  authenticated user to return. The check that does work is
  `gh api /installation/repositories --jq '.repositories[].full_name'`, which lists
  the one repository the token is scoped to.

A GitHub auth failure late in a long run means the **~1-hour token expired**. That is
not a broken environment and needs no infra escalation — the next heartbeat is issued
a fresh token.

The versioned `ci/check-commit-identity.sh` guard runs from `.husky/pre-commit` whenever
`PAPERCLIP_RUN_ID` is present. It asks git for the author and committer identities it is
about to record and requires both to match the single allowlisted delivery-bot identity.
On refusal it names the expected identity and the field that differs, but deliberately
withholds the resolved value because repository logs are public. With
`PAPERCLIP_RUN_ID` absent, it exits before resolving either identity, so human commits
are unaffected.

This commit-time guard does not close the identity channel by itself:

- `git commit --no-verify` skips it;
- a worktree that never ran `bash bin/setup-worktree.sh` has no `.husky/_` and silently
  runs no hook; and
- git does not run `pre-commit` for commits created by `rebase`, `cherry-pick`, `merge`,
  or `revert` (`git commit --amend` does run it).

The disclosure CI lane checks repository files and paths, not commit metadata.
The guard leaves host git configuration, host `gh` configuration, and the shared
clone's `.git/config` unchanged.

### The dev host has **no KVM / nested virtualization**

It is a cloud VPS. Android emulators cannot hardware-accelerate here, so
**native mobile E2E (emulator/simulator) does not run locally on this box** — it
runs in CI (`ci-mobile-e2e.yml`). Local verification on this host is limited to
the non-device checks (tsc/lint/jest, server tests, the server half of E2E). Plan
device-dependent verification for CI or a machine with virtualization.

---

## 3. Repository layout (top level)

```
app/        Flutter legacy app (bounded maintenance)
mobile/     React Native + Expo app (active feature work)
server/     NestJS backend (Postgres + Redis)
web/        Next.js web surface
openapi/    openapi.json contract + generated JS client (pnpm workspace member)
ci/         e2e-server.sh (shared E2E server lifecycle) + certificates/ (dev TLS recipe; the pair itself is generated, not tracked)
bin/        setup-dev.sh, setup-worktree.sh, flutter-analyze.sh
docs/        this handbook, react-native-migration/, multi-calendars.md
k8s/, terraform/   deployment infra
.claude/     agent config: rules/ (Architecture Book), agents/, commands/, skills/, settings.json
.github/workflows/  CI pipelines
.husky/      git hooks (pre-commit; inert until `.husky/_/` is generated)
```

---

## 4. Dev-environment setup (from a clean main checkout)

The canonical quickstart is `README.md`; the agent-relevant essentials:

1. **Start the backing services** (Postgres, Redis, nginx TLS proxy) — compose
   file lives in `server/`, but local commands use the repository wrapper:

   ```bash
   bin/server-compose.sh up -d
   ```

   - Postgres is published on host port **37291** (→ container 5432), Redis on
     **37292**, and an nginx TLS proxy on **1443** terminating
     `https://api.timecalendar.host:1443` using `ci/certificates/` — which the
     wrapper provisions for you (see "The dev TLS certificate" below).
   - The main checkout keeps Compose project `server`. A worktree derives
     `server-<lowercase-worktree-slug>-<8-char-path-hash>`, so its default
     network, containers, `postgres_data`, and `redis_data` volume names do not
     overlap another checkout. `bin/server-compose.sh project-name` prints the
     selected identity; an explicit valid `COMPOSE_PROJECT_NAME` wins unchanged.
   - Override only published host ports with `TIMECALENDAR_TLS_PORT`,
     `TIMECALENDAR_POSTGRES_PORT`, and `TIMECALENDAR_REDIS_PORT`. Container ports
     and Compose service discovery stay unchanged. For example:

     ```bash
     TIMECALENDAR_TLS_PORT=24443 TIMECALENDAR_POSTGRES_PORT=47291 \
       TIMECALENDAR_REDIS_PORT=47292 bin/server-compose.sh up -d
     ```

   - Generation and server tests can avoid nginx entirely:

     ```bash
     bin/server-compose.sh up -d postgres redis

     TIMECALENDAR_POSTGRES_PORT=47291 TIMECALENDAR_REDIS_PORT=47292 \
       bin/server-compose.sh up -d postgres redis
     cd server
     DATABASE_URL=postgres://postgres@localhost:47291/timecalendar_test \
       REDIS_URL=redis://127.0.0.1:47292 pnpm run generate:openapi
     ```

     Keep `DATABASE_URL` and `REDIS_URL` on the server command in sync with any
     alternate host ports; never rewrite the shared, symlinked `.env` to carry a
     worktree override.

   - For ownership/port troubleshooting, inspect the selected inputs and resolved
     model before considering any cleanup:

     ```bash
     bin/server-compose.sh project-name
     bin/setup-dev.sh --compose-config
     bin/server-compose.sh config --format json | jq '{name, networks, volumes, services}'
     ```

     `project-name` and `--compose-config` are file- and service-pure: they write
     nothing, generate no certificate material, and contact no service. A
     Compose-backed diagnostic such as `config`, or setup's nginx `ps` state
     query, takes the wrapper's pass-through path and may provision or renew the
     checkout-local, gitignored and untracked `ci/certificates/cert.pem` and
     `key.pem` pair. These diagnostics do not create, start, stop, restart,
     remove, or otherwise change any Docker resource.

     Shared-host resources may belong to another checkout. Routine setup must
     never stop, remove, prune, or otherwise clean another Compose project.

2. **Install dependencies** (the whole pnpm workspace, from the repo root):
   ```bash
   pnpm install       # web, server, mobile, openapi
   ```
   One root `pnpm-lock.yaml` covers every app; there is no per-app install.
3. **Server env:** copy `server/.env.sample` → `server/.env`; in dev most values
   default sensibly, so `NODE_ENV=development` is usually enough.
4. **Migrations do NOT auto-run in dev** (`RUN_MIGRATIONS=false`). After the stack
   is up, from `server/`:
   ```bash
   pnpm run db:migrate     # apply migrations
   pnpm run db:seed        # load fixtures (schools, school groups)
   pnpm run db:init        # drop + migrate + reseed from scratch
   ```
   The dev DB starts empty — the schools list is empty until seeded.
5. **Start the API server** (from `server/`): `pnpm run dev` → NestJS on **:3005**.

### `bin/setup-dev.sh` — machine-global app wiring (idempotent)

Run once per machine (not per worktree). It checks/fixes the four things that
otherwise all surface as the same opaque "Network Error" when the app talks to the
local HTTPS dev env:

1. `/etc/hosts` maps `*.timecalendar.host` → `127.0.0.1` (adds the line via sudo if
   missing),
2. `web/.env.local` exists (creates it from the sample),
3. the self-signed dev cert (`ci/certificates/cert.pem`) is trusted in the booted
   iOS Simulator (macOS only),
4. the API is reachable through nginx with a valid cert, and the backend answers on
   `:3005`.

The script prints the selected Compose project and effective TLS/Postgres/Redis
ports. `bin/setup-dev.sh --compose-config` prints only those diagnostics and does
not change files or contact a service. Its nginx check uses the effective TLS
port; its backend check remains `http://localhost:3005`.

### The dev TLS certificate

`ci/certificates/cert.pem` and `key.pem` are **generated on demand and not tracked**
(both paths are in the root `.gitignore`). Only the recipe is committed: `ssl.cnf` and
the two scripts.

- `bin/server-compose.sh` runs `ci/certificates/ensure-certificates.sh` before every
  Compose command, so bringing the stack up on a fresh checkout provisions the pair
  with no extra step. `bin/setup-dev.sh` runs the same guard before its trust step.
  (`bin/server-compose.sh project-name` and `bin/setup-dev.sh --compose-config` stay
  pure diagnostics and provision nothing.)
- The guard is a **no-op** until the renewal window: it regenerates only when the pair
  is missing or unreadable, or when the certificate expires within
  `TIMECALENDAR_CERT_RENEW_SECONDS` (default 30 days). It prints `generated` or
  `unchanged`. This is what keeps the certificate valid without churning it — rotating
  it invalidates every place you have trusted it.
- `TIMECALENDAR_CERT_DAYS` (default 3650) sets the lifetime of a newly generated pair.
- To rotate deliberately, run `ci/certificates/generate-certificates.sh`; it always
  rewrites the pair. Then `bin/server-compose.sh restart nginx` (nginx reads the
  certificate at start) and re-trust it.
- **Each checkout has its own pair**, because each mounts its own `ci/certificates`.
  Trusting the certificate in a simulator, keychain, or browser store is therefore
  per-checkout: after switching worktrees, re-run `bin/setup-dev.sh` so the right
  certificate is the trusted one.
- No CI path reads the pair: the `test` job starts `postgres redis` explicitly, and
  `ci/e2e-server.sh` names `server`, so neither starts nginx.

### Firebase

The server reads `server/config/serviceAccountKey.json` at import time and **cannot
boot without it**. For real dev you supply a Firebase service-account key (see
`README.md`). For E2E the harness mints a **throwaway dummy RSA key** automatically
(`scripts/generate-dummy-firebase-key.sh`) — nothing in the E2E path calls Firebase.
**Never commit real Firebase keys or certs** (GitHub Push Protection also blocks them).

### Server health and process lifecycle

The server exposes two operational health routes with distinct roles:

- `GET /health` is the dependency/readiness signal owned by `SharedHealthModule`; it
  includes the existing Postgres ping and can fail when the database is unavailable.
- `GET /health/live` is the process-liveness signal; it returns
  `{"status":"ok"}` without calling Postgres, Redis, Firebase, S3, or queues.

The production server image starts with exec-form `node dist/main`, making Node PID 1
so Docker and Kubernetes `SIGTERM` signals reach Nest's shutdown hooks directly. To
prove the built image's command, PID 1, routes, and graceful shutdown against local
Postgres and Redis, generate a dummy key and run:

```bash
./ci/generate-dummy-firebase-key.sh /tmp/serviceAccountKey.json
./ci/test-server-runtime.sh <server-image> /tmp/serviceAccountKey.json
```

---

## 5. Git worktree management

Feature work is done in **git worktrees**, one per Paperclip issue, kept together in a
`<checkout>-worktrees/` directory that is a **sibling of the main checkout** — where
`<checkout>` is wherever this repository is cloned on the machine. The autonomous
dev-cycle squad also has long-lived per-agent worktrees (`planner`, `applier`,
`simplifier`, `reviewer`, `foundingengineer`) in the same directory. Example live layout:

```
<checkout>/              [main]   ← main checkout
<checkout>-worktrees/
  ├── foundingengineer   [agent/foundingengineer]
  ├── planner            [agent/planner]
  ├── reviewer           [agent/reviewer]
  ├── simplifier         [agent/simplifier]
  └── tim-134            [TIM-134-mobile-school-selection]   ← per-issue
```

### The worktree gotcha and the fix

A `git worktree` checks out only **tracked** files. Everything gitignored-but-required
is therefore **missing** in a fresh worktree. The missing set:

- env files: `server/.env`, `web/.env.local`, `mobile/.env`, `mobile/.env.local`
- the Firebase key `server/config/serviceAccountKey.json`
- `mobile/expo-env.d.ts` (Expo-generated; `tsc` fails without it)
- the generated husky helper (`.husky/_/`)
- all `node_modules`

Git's `core.hooksPath` points at `.husky/_`, so a worktree that has not run the setup
below runs **no hooks at all, silently** — no warning, nothing linted or formatted.
The commit simply succeeds. There is no hook-side place to print an advisory, because
nothing of ours runs; the countermeasure is running the setup first, below.

**The first thing you do in a new worktree is run this** (idempotent; no-op in main):

```bash
pnpm run setup:worktree     # → bin/setup-worktree.sh
```

It (1) resolves the main checkout, (2) **symlinks** the branch-independent secrets
from main (single source of truth), and (3) runs one root `pnpm install --frozen-lockfile` (falling back to
`pnpm install`) for the whole workspace, then `pnpm exec husky` to restore
the pre-commit hook. Machine-global setup (`/etc/hosts`, cert trust from
`setup-dev.sh`) is shared across worktrees and does **not** need re-running.

> **`core.hooksPath` is host-wide, and the last install wins.** It is a single value
> in the _shared_ `.git/config`, so it is the same for every worktree on this host.
> Installing husky anywhere rewrites it everywhere: husky 9 sets `.husky/_`, husky 7
> set `.husky`. A worktree on an older, husky-7-pinned branch therefore flips it back
> whenever it provisions. The symptom is a **worktree that silently stops linting**;
> the fix is to re-run `pnpm run setup:worktree` in the affected worktree. Note that
> `git config --get core.hooksPath` is **not** a readiness check — it reads that one
> shared slot, so it returns the reassuring answer even in a worktree that is not
> linting. Check `test -x .husky/_/pre-commit` instead.

> When dispatching pipeline sub-agents in `isolation: "worktree"`, the fresh
> worktree needs `pnpm run setup:worktree` before any build/test/commit. If a squad
> agent stalls with an `ENOENT mkdir` it usually means its worktree vanished — the
> recovery is to re-run the worktree sync/setup.

---

## 6. How changes are committed

- **Conventional commits** (`feat(mobile): …`, `fix(server): …`, `chore: …`,
  `refactor(mobile): …`, `docs: …`, `perf(server): …`). Subject names the scope and,
  where relevant, the Paperclip issue id and roadmap step, e.g.
  `feat(mobile): personal-events CRUD UI … (TIM-133, B2)`.
- **Mandatory commit footer.** Two footers are in use, by role:
  - **The Paperclip founding-engineer agent** ends every commit with:
    `Co-Authored-By: Paperclip <noreply@paperclip.ing>`
  - **The dev-cycle squad sub-agents** (implementer/simplifier) end commits with:
    `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`
    A future system should standardize on one footer; the point is that **every
    commit carries an attributable co-author footer**.
- **Pre-commit hook** (`.husky/`, via root `prepare`/`husky`): the
  [delivery-identity guard](#github-delivery-identity-the-paperclip-github-app) runs
  before `lint-staged`; `lint-staged`
  runs `dart format` + `bin/flutter-analyze.sh` on staged `*.dart` (the `app/`
  surface), `eslint --cache --fix` on staged `mobile/` sources, and
  `oxlint --fix` + `oxfmt` on staged `server/` and `web/` sources. In a worktree
  without `.husky/_/` **no hook runs at all and the commit succeeds silently** —
  there is no warning, so run `pnpm run setup:worktree` before you rely on the
  hook. Do **not** bypass hooks/signing/CI unless a task explicitly requires it
  and the reason is in the commit message.
- **Logical commits.** Decompose work into reviewable commits as you go, on a
  feature branch, not on `main` (except the explicit "commit docs to main" kind of
  task like this one).
- **Secrets.** Never commit secrets, credentials, customer data, Firebase keys, or
  certs. If one appears in a diff, stop and escalate.

---

## 7. End-to-end & test harnesses

> **On "Playwright".** The migration ticket referred to Playwright, but the
> repository does **not** use Playwright for its automated E2E — it appears only as
> a transitive lockfile entry. The Playwright **MCP server** is wired
> into the agent runtime for ad-hoc **browser-driven verification** (the `verify`
> skill can drive a real browser via `mcp__playwright__browser_*` tools), useful for
> checking the `web/` surface or rendered pages. The project's **automated E2E
> smoke tests** are **Maestro** (for `mobile/`) and **Flutter `integration_test`**
> (for `app/`). Both stand up the **real NestJS backend** — nothing mocked end to
> end. A future system should treat Maestro + Flutter integration tests as the
> smoke-test gate, and Playwright/MCP as an interactive verification aid.

### Shared server lifecycle — `ci/e2e-server.sh`

Every E2E harness in the repo boots the backend through this one script, so server
boot/seed/teardown is single-sourced. Docker owns the lifecycle:

```bash
ci/e2e-server.sh up   [--native]   # boot + seed a healthy stack on :3005
ci/e2e-server.sh down [--native]   # stop and remove everything it started
ci/e2e-server.sh logs [--native]
```

- **compose mode (default):** mints the dummy Firebase key, brings up Postgres and
  Redis with `docker compose up --wait`, runs a one-shot seed `db:init` into the
  isolated **`timecalendar_test`** database, then brings up the server (built from
  source unless `E2E_SERVER_IMAGE` points at a prebuilt image, as CI does). The
  server reads the database at bootstrap, so it starts only after the seed.
- **`--native` mode:** for Docker-less hosts (e.g. GitHub macOS runners) — the
  caller provisions Postgres/Redis, the script seeds, mints the key, boots the
  server as a pid-tracked process, and waits on `/health`. Only service
  provisioning differs; seed/key/env/port(3005)/health are identical.

### Unit / component tests

- **`mobile/`:** `pnpm test` (= `jest --ci`), `pnpm test -- --coverage` for the gated
  run. Coverage is **enforced** (K-3 / ADR 003): `coverageThreshold` in
  `mobile/jest.config.js` — **90% lines+branches** on logic globs
  (`src/{features,hooks,storage,db,i18n,firebase,theme}/**`) and a **70% global**
  floor; presentational `src/components/**` is covered by behavior tests but exempt
  from the 90% gate. Tests mock at the `customFetch` mutator seam, never the network.
- **`server/`:** `pnpm test` (Jest, rooted at `server/src`, needs Postgres/Redis — it
  provisions a worker-isolated database per Jest worker).
- **`server/` static checks** (no services needed, a few seconds in total):
  `pnpm run format:check` (Oxfmt), `pnpm run lint:check` (Oxlint, config in
  `server/oxlint.config.mts`), `pnpm run typecheck` (TypeScript 7 through the
  `typescript7` alias and `tsconfig.typecheck.json`; `nest build`, ts-jest and
  ts-node keep TypeScript 5 and `tsconfig.json`). `pnpm run lint` / `pnpm run format`
  apply the fixes.
- **`web/` static checks** (under a second each): `pnpm run format:check` (Oxfmt),
  `pnpm run lint:check` (Oxlint, config in `web/oxlint.config.mts`: the
  `eslint-config-next/core-web-vitals` rules ported), `pnpm run typecheck`
  (`next typegen` for `next-env.d.ts` and the route types, then TypeScript 7
  through the `typescript7` alias; `next build` keeps TypeScript 5). The
  `@timecalendar/api-client` types come from `openapi/javascript/dist`: build it
  once with `pnpm --filter @timecalendar/api-client run tsc` from the repo root.
- **`server/` E2E smoke:** `cd server && pnpm run test:e2e -- --runInBand`
  (= `jest --config ./test/jest-e2e.json`). A committed, server-owned config with its
  own discovery root: `server/test/**/*.e2e-spec.ts` only, so it and `pnpm test` can
  never rediscover each other's specs. It is an **in-process Nest HTTP smoke** — it
  boots a Nest testing module and asserts a real route over Supertest — and is
  deliberately **dependency-free**: no Firebase key, Postgres, Redis, or queue worker,
  so it runs from a clean checkout with no services up. It is enforced in CI as its own
  `Run server E2E tests` step (§10). It does **not** replace `ci/e2e-server.sh`, which
  still owns the real-backend lifecycle for the Maestro and Flutter device E2E; a spec
  that needs a backing service belongs in the `server/src` suite or behind that script.
  `--passWithNoTests` is banned — an empty E2E suite must stay red.
- **`app/` (Flutter):** `flutter test` (mocktail + Riverpod conventions).

### Mobile E2E — Maestro (`mobile/e2e/run_e2e.sh`)

```bash
cd mobile
./e2e/run_e2e.sh              # up once → one process per top-level YAML → down once
./e2e/run_e2e.sh --keep-up    # leave the stack up for debugging
./e2e/run_e2e.sh --native     # Docker-less host
./e2e/run_e2e.sh --startup-attempts 2          # Android CI
./e2e/run_e2e.sh --native --startup-attempts 4 # iOS CI
```

- Flows live in `mobile/.maestro/*.yaml` (e.g. `schools.yaml`, `settings.yaml`,
  `personal-events.yaml`) and are shared across iOS+Android (assert stable seeded
  text, no per-platform selectors).
- The wrapper owns only the Maestro half; the server half is `ci/e2e-server.sh`.
- Each top-level YAML is discovered lexically and receives a fresh Maestro
  process. Attempts default to one. `--startup-attempts` is bounded to 1–4 and
  retries **structurally**, from Maestro's per-flow `commands.json` rather than
  from stack-trace text (ADR 038, `mobile/e2e/classify-maestro-attempt.mjs`): an
  attempt is retryable only when the output holds no assertion evidence, no
  independent earlier command reached `FAILED`, and the final restart epoch
  contains only startup commands or non-evaluated assertions (or no record
  exists because the session died before opening the flow). A failed
  `runFlowCommand` is non-independent only while it remains the final startup
  command's live lower-depth ancestor, with every intervening entry deeper;
  same-depth or closed wrappers and failed child verdicts stay terminal. The
  latest explicit launch/stop/open
  command at the failing command's depth begins that epoch: a completed assertion
  in an earlier phase may be ignored, but an evaluated assertion or non-startup
  interaction in the current epoch is terminal. Malformed records fail closed.
  Every retry reruns the entire top-level flow in a fresh process. A deterministic
  launch failure matches the startup shape too and simply exhausts the four
  attempts, still red.
- It does **not** build/install the app. A **release-config, `development`-variant**
  build with the independent `development` backend capability must already be
  installed on the connected simulator/emulator. Supply the complete build
  contract, with `EXPO_PUBLIC_API_URL` baked to the platform's host path:
  - Android emulator: `http://10.0.2.2:3005`
  - iOS simulator: `http://localhost:3005`
  ```bash
  APP_VARIANT=development BACKEND_ENVIRONMENT_CAPABILITY=development \
    EXPO_PUBLIC_API_URL=http://10.0.2.2:3005 \
    npx expo run:android --variant release
  APP_VARIANT=development BACKEND_ENVIRONMENT_CAPABILITY=development \
    EXPO_PUBLIC_API_URL=http://localhost:3005 \
    npx expo run:ios --configuration Release
  ```

### Flutter E2E — `app/integration_test/run_e2e.sh`

Same shared server lifecycle; runs each `integration_test/*_flow_test.dart` as its
own `flutter test` process (process-per-flow, because `Firebase.initializeApp`
throws `[core/duplicate-app]` on a second call in one process).

---

## 8. Plans — on the ticket

Every non-trivial feature has a written plan on its ticket before any code is
written. This is what makes the work auditable and lets a fresh agent resume.

A plan covers the scope (in and out), the design with a `## Decision` block for each
load-bearing call, testable requirements, and a task checklist. The checklist is the
implementer's contract: feature work **plus** the Architecture Book update,
local-green verification, and a CI proof test. Durable decisions go to the
Architecture Book and its ADR log, not to a separate spec tree in the repository.

The plan lifecycle is wrapped by the `/ship` pipeline below.

---

## 9. The autonomous build pipeline: plan → apply → simplify → review

Features are built by a **four-stage pipeline** with a distinct sub-agent per stage,
so concerns stay separated. The orchestrator is the `/ship` command
(`.claude/commands/ship.md`); the agents are defined in `.claude/agents/`. The main
loop acts as the **conductor** — it owns git/PR/merge and dispatches the sub-agents;
it does **not** write the change's code itself.

| Stage           | Sub-agent (`.claude/agents/`)       | Does                                                                                                                                                                                                                         | Skill used    |
| --------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **1. PLAN**     | `change-planner` (opus)             | Turns a roadmap step / feature idea into a complete, apply-ready plan on the ticket (scope + design + requirements + tasks). **Decides autonomously**, records load-bearing decisions in the plan, inboxes human-only items. | —             |
| **2. APPLY**    | `change-implementer` (opus)         | Implements every task on the branch, updates the Architecture Book, gets **local green** (`tsc`/`lint`/`jest` in `mobile/`), commits. Also the FIX phase on reviewer findings.                                               | —             |
| **3. SIMPLIFY** | `change-simplifier` (opus)          | Quality-only cleanup of the diff (reuse, dedup, dead-code, altitude). No behavior changes, no bug hunting. Commits only if it changed something.                                                                             | `simplify`    |
| **4. REVIEW**   | `change-reviewer` (opus, read-only) | The **merge gate**. Runs `code-review` at high effort, verifies plan/DoD/Architecture-Book/R-1, re-runs local green, emits a structured `VERDICT: APPROVE \| REQUEST_CHANGES`.                                               | `code-review` |

### The `/ship` conductor flow (`.claude/commands/ship.md`)

```
0. git fetch && git switch -c feat/mobile-<slug> origin/main
1. PLAN      → change-planner       (returns CHANGE/BRANCH/SUMMARY/HUMAN_BLOCKED/ADR_NOTES)
2. APPLY     → change-implementer   (tasks done, book updated, local green, commits)
3. SIMPLIFY  → change-simplifier
4. REVIEW    → change-reviewer      (parse VERDICT block)
5. LOOP      REQUEST_CHANGES → implementer(fix) → simplifier → reviewer  (cap: 3 rounds,
             then inbox-escalate, leave PR draft, stop)
6. PR        push, gh pr create (ready, not draft), body ends with the Claude Code footer
7. MERGE     wait for green, then squash-merge
```

### Critical merge invariant — `main` is **NOT a protected branch**

`gh pr merge --auto` would merge the instant the PR is mergeable, **before CI
finishes**. So the conductor must **enforce green itself**:

```bash
gh pr checks <pr> --watch --interval 30      # gate: the test-mobile job (gen-drift, tsc, lint, jest)
gh pr merge <pr> --squash --delete-branch    # ONLY after all required jobs report SUCCESS
```

The reviewer's `APPROVE` + green CI are the only conditions for a zero-touch merge.
Never merge on a red or unfinished CI. (Because main is unprotected, also re-verify
state after dependabot/batch merges.)

### Parallel pipelines

Independent steps may run as concurrent background pipelines in isolated worktrees,
**but merges are serialized**: merge one PR, rebase the others onto the new `main`,
then merge — because changes share files (`docs/mobile/architecture-book/architecture.md`,
`mobile/app.config.ts`, lockfiles) and parallel zero-touch merges can break each
other. Respect real dependencies (e.g. splash depends on theming).

### Solo fallback

When the dedicated squad is not staffed, the founding-engineer agent runs all four
stages itself **but keeps them as distinct sub-agent invocations** so the separation
of concerns holds. The `ship` skill is the solo equivalent of the `/ship` command.

---

## 10. CI pipelines (`.github/workflows/`)

| Workflow                | Trigger                                                  | What it gates                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`ci-mobile.yml`**     | push touching `mobile/**` or `openapi/**`                | The fast `test-mobile` job: **generated-client drift check** (`pnpm run generate` must produce no diff in `src/api/generated`), generate Expo type decls (`npx expo customize tsconfig.json`), **`tsc --noEmit`**, **`pnpm run lint`** (`--max-warnings 0`), **`pnpm test -- --coverage`** (coverage gate in config). This is the gate the conductor watches for `mobile/` changes. |
| **`ci-mobile-e2e.yml`** | daily on `main`; manual dispatch with a required ref/SHA | Informational native Maestro health on Android and iOS. Preparation resolves one SHA; every scheduled and manual run builds the server image and runs both platforms against it, with no skip. Slow (~20–30 min/platform); builds its own server image.                                                                                                                          |

The native workflow pins and prints Maestro 2.8.0 in both jobs. Android bounds
the Release Gradle build to 3072 MiB heap, 1024 MiB Metaspace, two workers, and
no daemon. iOS prints the Xcode path/version and available plus selected
simulator name, UDID, and runtime. Local shell/static checks prove harness and
workflow control flow, including the complete `APP_VARIANT=development`,
`BACKEND_ENVIRONMENT_CAPABILITY=development`, and platform-local URL contract in
every prebuild and release-compilation step. No job or step carries a condition
other than `if: failure()` on diagnostics, so a scheduled run's conclusion is the
lane's state (ADR 071). Manual dispatch resolves the required ref once and runs
both platforms. All invocations serialize
without cancellation, and failures retain each platform's Maestro and server-log
artifacts. These results are diagnostic maintenance evidence, not ordinary
feature-merge proof.
| **`ci-build-deploy.yml`** | every push (deploy self-gates to main/production) | Server/web images, server tests, deploy. Its `test` job runs, against the image built from the same SHA: `Run tests` (`npm run test`), **`Run server E2E tests`** (`npm run test:e2e -- --runInBand` — the in-process Nest HTTP smoke of §7; a missing config, zero discovered specs, or a failed assertion fails at that named step), `Verify server image runtime lifecycle`, and the OpenAPI drift check. |
| **`ci-flutter.yml`** | main/production pushes touching `app/**` | Legacy Flutter `test-app` + `test-e2e` (R-5 bounded maintenance). |
| **`delete-old-images.yaml`** | daily schedule and manual dispatch | GHCR retention for the server and web packages. Scheduled runs delete eligible old versions; manual runs are always dry-run. |

The native workflow has no pull-request or push trigger. For E2E-focused work or
diagnosis, dispatch it manually with the exact implementation ref/SHA; ordinary
pull requests rely on baseline selector, harness, workflow-structure, type, lint,
unit/component, and integration checks. Scheduled failures are maintenance signals
and do not block unrelated delivery.

### GHCR retention contract

`delete-old-images.yaml` invokes `snok/container-retention-policy@v2` separately for the exact
`timecalendar` and `timecalendar-web` package names. The cleanup job grants only
`packages: write` and authenticates both invocations with the repository's ephemeral workflow
token in `github-token` mode; it does not depend on a stored personal token.

The daily schedule may delete versions older than the selected cut-off. Every manual dispatch
derives dry-run mode from the workflow event, so callers can select a timezone-aware cut-off but
cannot enable deletion. Both package steps default to `1 week ago UTC`, preserve the `latest` and
`production` tags, and retain at least five versions.

Validate this contract locally without credentials or network access:

```bash
node --test ci/check-ghcr-retention.test.mjs
node ci/check-ghcr-retention.mjs
```

### Disclosure scan — `ci/disclosure-scan.mjs`

This repository is public. The `scan-disclosure` job in `ci-build-deploy.yml` fails a
branch that would publish an identifying string — a personal name, login, address, or
home directory — into it. It checks the full contents of touched files against a
count-keyed baseline, then checks added lines and added or renamed paths over the merge
base without that baseline. Commit author and committer identities, commit messages,
and co-author trailers in those messages are outside its scope. Human contributors
can use their own commit identity. It runs on every push and needs no configuration.

Why a job and not a rule: the rule is already written down, and it is what failed. On a
change about identity or authentication the accurate observation and the forbidden
string are the same text, so the sentence reads as correct to every reviewer, because it
is correct. A grep for _categories_ prescribes a mechanical act and supplies nothing
mechanical to act with.

Three layers, each independent:

1. **Derived** — identities taken from this repository's own commit authors. They are
   already public in the history, so reading them discloses nothing and configures
   nothing. Platform and bot identities contribute no vocabulary, and neither does a
   role local part such as `noreply`, which identifies nobody. This vocabulary is used
   to scan file contents and paths; the identities themselves are not findings.
2. **Structural** — shapes, not values: an address on a domain that is not allowlisted,
   a bare profile URL, a home directory, a co-author trailer that is not a role address.
3. **Configured** — the optional `DISCLOSURE_PATTERNS` repository secret, for strings the
   history does not contain. It is absent on forks and until an owner sets it; its
   absence degrades coverage and never disables layers 1–2. Every run logs which layers
   were active, as counts only, so its presence is verifiable from the log alone.

   Each nonblank line is a regular expression, optionally followed by `::` and a probe
   string that the expression must match. The scanner splits on the first delimiter, so
   the probe may contain it; a pattern that needs to match the delimiter can express a
   colon with a character class. Entries are separated only by newlines because commas
   are regular-expression syntax. An expression that does not compile, or that does not
   match its probe, fails closed by line number without printing either column.

   The census reports `present, N entries, N compiled, self-test C/N`. A pattern-only
   entry is active but has no positive control, so it contributes to the entry and
   compiled counts while the scanner explicitly reports it as unverified. Full self-test
   coverage proves each supplied probe matched; it does not prove that a pattern covers
   every value the operator intended.

Two properties are load-bearing:

- **No denylist is committed.** A denylist is a list of the exact strings that must not
  be published, so a copy inside the repository it guards publishes them. Patterns are
  derived at run time or injected as a secret. `ci/disclosure-allowlist.json` is the
  inverse — it may only ever hold strings that are already safe to publish.
- **A finding never prints what it matched.** Actions logs on a public repository are
  public, so a gate that echoed the offending line to help the author would republish
  the string it just caught, somewhere nobody thinks to scrub. Findings carry a location
  and a class, and nothing else — open the location locally to see the match.

#### Count-keyed baseline

`ci/disclosure-baseline.json` records the repository's existing content footprint as
safe `{path, id, count}` entries. It has two independently generated lanes: `entries`
for the contributor preflight and `ciEntries` for this CI gate. A count is safe to
commit because it records how many occurrences exist without recording the string that
matched. A denylist remains runtime-only.

The baseline supplies the full-file layer. A touched file passes while each class stays
at or below its pin; a larger count, an unpinned class, or an unpinned dirty path fails.
The added-line layer is deliberately baseline-free, so deleting one old occurrence and
adding a different occurrence cannot pass merely because the total stayed constant.

Use full generation only after a deliberate detector or source change that requires a fresh CI
census. Run it at the branch's landing commit, after rebasing, and review every change to its
counts:

```bash
node ci/disclosure-scan.mjs --generate-baseline > disclosure-baseline.next.json
mv disclosure-baseline.next.json ci/disclosure-baseline.json
node ci/disclosure-scan.mjs --check-baseline
```

After a legitimate occurrence removal, use reduction-only convergence instead. It carries the
preflight `entries` lane through unchanged and considers only keys already committed in
`ciEntries`: equal counts stay equal, lower counts shrink, zero counts disappear, and measured
increases retain the lower committed pin. Newly measured keys are omitted, so new and increased
findings remain unpinned and continue to fail the existing enforcement layers.

Generate and review the candidate before replacing the committed file:

```bash
node ci/disclosure-scan.mjs --converge-baseline > disclosure-baseline.next.json
diff -u ci/disclosure-baseline.json disclosure-baseline.next.json
mv disclosure-baseline.next.json ci/disclosure-baseline.json
node ci/disclosure-scan.mjs --check-baseline
```

Convergence preserves configured-source pins when `DISCLOSURE_PATTERNS` is absent because their
counts cannot be remeasured in that state. Use full generation for intentional additions; never use
convergence to accept a new detector finding or a count increase.

The invariant is non-increasing: a pin that grows is a review finding, while a pin that
shrinks records completed cleanup. CI remeasures `ciEntries`; it cannot claim to
remeasure `entries` without the preflight's runtime-only pattern input. When the optional
configured source is absent, the check reports that coverage is degraded and still
remeasures all derived and structural classes.

`ci/certificates/` is excluded from generation on purpose. Credential material must be
removed and generated for tests, never normalised as accepted repository footprint.

Clearing a failure: scrub the string, or, if it is benign, add the applicable public-safe
domain, reserved route, role address, product identifier, or narrow home-path
prefix to the allowlist. Home-path entries are prefixes, never arbitrary account names:
allowlisting an account would hide every directory below it, including the host layout the
rule exists to catch. Two published identifiers — the reverse-DNS application id and the
mobile backend project id — embed a personal handle, are fixed at creation, and sit in
committed native config; both are exempted by shape, never by naming them.

`creditPaths` is now a path-only lane for load-bearing application entry-point paths
whose own text matches. Wildcards keep the identifying segment out of the allowlist.
It narrows an existing path only; a path the branch creates or renames still fails. The
credit surface's content is represented by baseline counts instead of permanent path
amnesty. Rewriting a credit line itself remains a hard stop in both mechanisms; any
exception is a procedural decision, never a scanner flag.

Tests: `node --test ci/disclosure-scan.test.mjs`. They run in the same job, ahead of the
scan, and every fixture is synthetic and assembled at run time so that the test file
itself is not a finding.

### OpenAPI contract drift

`openapi/openapi.json` is the single server↔mobile contract. Regenerate it with
`pnpm run generate:openapi` in `server/`. It needs only Postgres and Redis, so the
supported prerequisite is `bin/server-compose.sh up -d postgres redis` from the
repository root; nginx and its TLS port are not required. With alternate ports,
use the matching test-profile `DATABASE_URL` and `REDIS_URL` shown in §4. The
mobile client (`mobile/src/api/generated/`, Orval-generated) is **committed and never
hand-edited** — `pnpm run generate` in `mobile/` regenerates it; CI fails on drift.

---

## 11. Paperclip control plane (agent management)

The agents are coordinated by **Paperclip**, a control-plane the team is planning to
migrate away from. What a replacement system must replicate:

- **Work tracking.** Work is issues `TIM-NNN` with status (`backlog`/`in_progress`/
  `blocked`/`done`), priority, assignee, parent/child relationships, and a comment
  thread. The migration roadmap maps to issues (e.g. Feature A = Settings = TIM-130/131,
  Feature B = Personal events = TIM-132/133).
- **Heartbeats.** An agent is woken with a **wake payload** scoped to one issue. It
  must take concrete action that heartbeat (not just plan), leave durable progress,
  and **update the issue with a comment before exiting**. Long/parallel work is
  delegated to **child issues** rather than polled (a poll loop dies when the
  heartbeat ends — see the "no background watch across heartbeats" lesson).
- **Checkout / assignment.** The harness checks out an issue for the run; the agent
  works only on assigned/handed-off issues and respects company/budget/pause/cancel
  boundaries.
- **Escalation.** Blocked work is set `blocked` **with the unblock owner and exact
  action named** — never a bare "blocked". Human-only steps go to
  `docs/react-native-migration/inbox/` tagged `(HUMAN: …)` and do **not** block the
  rest of the change.
- **Interactions.** Structured requests to the board/user use issue _interactions_
  (`suggest_tasks`, `ask_user_questions`, `request_confirmation`) — e.g. plan
  approval before spawning implementation subtasks.
- **Roles.** The founding-engineer agent reports to a CEO agent and owns technical
  delivery; the dev-cycle squad (planner/applier/simplifier/reviewer) are separate
  agents when staffed.

The `paperclip` skill wraps the control-plane API; `paperclip-converting-plans-to-tasks`
and `paperclip-create-agent` cover planning→issues and hiring. **These are
coordination mechanics, not the domain work** — a new agent system replaces this
layer entirely while keeping §§4–10 (the repo-anchored dev process) unchanged.

### Memory

The agent keeps a persistent file-based memory at
`~/.claude/projects/<project-slug>/memory/` (a `MEMORY.md` index + one fact per file).
It records non-obvious project state, feedback, and lessons learned (e.g. the worktree
gotcha, "main has no branch protection", dependency-bump pitfalls). A replacement
system should carry equivalent durable cross-session memory.

---

## 12. Quick reference — "I'm a new agent, get me building"

```bash
# 0. Toolchain: Node 24.13.0, Docker, gh as paperclip-timecalendar[bot] (GitHub App token, HTTPS), JDK, Flutter at $HOME/flutter
nvm use                                   # honors .nvmrc

# 1. Dev env (once per machine)
bin/server-compose.sh up -d               # isolated project; Postgres:37291 Redis:37292 nginx:1443
pnpm install                              # the whole workspace, from the root
cd server && cp .env.sample .env          # NODE_ENV=development
pnpm run db:migrate && pnpm run db:seed   # from server/
pnpm run dev                              # NestJS on :3005
bash bin/setup-dev.sh                     # /etc/hosts, web/.env.local, cert, reachability

# 2. Per worktree (the FIRST thing you run in a fresh worktree)
pnpm run setup:worktree                   # symlink secrets + pnpm install + husky

# 3. Build a feature (the pipeline)
/ship "<roadmap step or feature>"         # plan → apply → simplify → review → PR → merge
#   or manually: plan on the ticket → implement → simplify → code-review

# 4. Verify (mobile)
cd mobile && pnpm run typecheck && pnpm run lint:check && pnpm test --coverage
cd mobile && ./e2e/run_e2e.sh             # Maestro E2E (needs an installed dev-variant build + device)

# 5. Ship
git commit ...                            # conventional + Co-Authored-By footer; husky runs
gh pr create --fill                       # main is UNPROTECTED — never --auto
gh pr checks <pr> --watch --interval 30   # wait for green
gh pr merge <pr> --squash --delete-branch # only after SUCCESS
```

Before troubleshooting ownership or ports, use the inspection commands in §4.
Do not routinely stop, remove, or clean Docker resources owned by another checkout;
identify the owning project and coordinate an explicit cleanup instead.

**The non-negotiables:** keep the Architecture Book (`docs/mobile/architecture-book/`) and its
Definition of Done binding; encode rules before documenting them (R-1); the reviewer
is the sole merge gate; never merge on red; never block on human-only work (inbox it);
leave the codebase more idiomatic than you found it.
