# R11. Testing, environments, release and rehearsal

Research for the cloud sync plan. Question: how can coding agents deliver this project and prove it works, safely?

- Date of every check: 2026-12-23.
- `timecalendar` code: reference checkout at `02f4ed27` (origin/main, 2026-12-18). Paths are relative to the repository. Paths that start with `platform/`, `<sister-app>/`, `tasks/` or `keycloak/` belong to those repositories.
- **OBSERVED**: read in code, in CI history or on an official page, or run by me. **INFERRED**: my reasoning. **NOT CHECKED**: could not verify.
- R03, R04, R05, R06 and R08 are the other research files in this folder. I do not repeat them. Section 10 lists where they disagree.

---

## 1. Summary (10 lines)

1. **The hard part can be tested by agents, in pull requests.** I ran the shipped Drizzle driver and all 8 mobile migrations on real SQLite with a 25-line adapter. Two writes in one transaction, which is what a change and its outbox row need, are saved or rolled back together. 500 scripts took 7.8 seconds.
2. **There is no working device test today.** The nightly Maestro run has failed every night since 2026-11-17. Repair it before counting on it.
3. **The contract is only guarded on one side.** CI checks the server and mobile clients for drift. I found no such check for the web client, and web browser tests use a fake backend.
4. **Local sign-in: copy the sister app and Tasks.** One shared local Keycloak realm, seeded users, and a second local realm that plays Google and Apple. Do not create one realm per checkout: nothing would clean them up.
5. **Most setup is Terraform that agents can merge.** The owner is needed for 20 steps: about 5 hours of decisions and console work, then about 3 hours on devices and release. About half can start before any code exists.
6. **Put the two native pieces in the v4 binary before it ships.** They are `expo-secure-store` and a second URL scheme. If they land on main after v4 ships, main can no longer send over-the-air fixes to v4.0 users.
7. **Gate sign-in on the installed native version plus a server answer.** A version bump does not change the update fingerprint, so without this gate an over-the-air update from main would put sign-in into a v4.0 app that Apple reviewed as "no account, no sign-in".
8. **An off switch is safe because the app is local first.** Use the existing `feature_flag` table, a `503 SYNC_PAUSED` answer, and keep deletion and export working while paused.
9. **Slice by outcome, not by layer.** Aim for 300 to 1,200 changed lines outside tests per pull request, with the server part first. The riskiest chain, sign-in and deletion on a phone, goes first.
10. **Day one needs six alerts, one dashboard, one account lookup and nine rehearsals.** TimeCalendar has no alert and no restore runbook today.

---

## 2. Recommendations, ranked by confidence

### Very high confidence

1. **Test the write path on real SQLite in Jest.** Add the adapter from section 3.3 to `mobile/src/test-support/`. Every sync repository test then uses the real driver, the real migrations and real transactions.
2. **Build the simulator before the second collection.** R06 section 5 is the right design. Prove it with its 11 planted bugs, and run about 500 scripts in each pull request.
3. **Use one shared local realm, not one per checkout.** `worker-env` has no teardown step for a realm. The sister app and Tasks already serve every checkout from one realm.
4. **Gate the client on `nativeApplicationVersion` and on a server answer.** Both must say yes. A flag alone would let an update add accounts to an app that was reviewed without them. A version check alone cannot be switched off.
5. **Put the new alerts in the TimeCalendar Grafana folder.** Email from folders without their own route is muted around the clock (`platform/terraform/envs/observability/contacts.tf:77`, `:118`, `:244`).
6. **Ship account deletion before any data can be stored.** R04 says the same, and the stores require it.
7. **Create the reviewer account as email plus password.** Google Play wants access that works at any time, from anywhere, with no one-time code.

### High confidence

8. **Put `expo-secure-store` and the second URL scheme in the v4 candidate.** The owner decides, because the v4 cutover is theirs (`mobile/RELEASES.md:93`).
9. **Send a client version header from v4.0 on.** No client sends one today. It cannot be added later to phones that stop updating.
10. **Repair the nightly device tests, or replace them, before the first sign-in screen.** Otherwise each ticket will claim device proof that does not exist.
11. **Treat `mobile/` on main as "could reach v4.0 users today".** Production updates are published from main. Migrations must only add tables or nullable columns, and data refactors wait until v4 is stable.
12. **Add one browser test against the real server** with two browser contexts and a throwaway Keycloak, as Tasks does. Run it nightly and on demand, not on every pull request.
13. **Plan narrow tickets with an exclusive list of files.** Tasks worked this way and has by far the lowest rework rate among the four repositories I measured.

### Medium confidence

14. **Beta through TestFlight and Play testing with the real candidate build.** No secret unlock gesture and no account allowlist in the public app.
15. **Launch mobile first, then web.** Web screens that need no account can ship at any time.
16. **Use the `feature_flag` table for the beta and Flipt later.** The table works today in production. Flipt needs four setup steps.
17. **Begin with calendars, then hidden events.** Calendars give a new phone its timetable. Hidden events are the smallest real test of the record protocol.

### Lower confidence

18. **Size of the project: about 40 to 50 pull requests.** Based on the account projects of Tasks and of the sister app and on R03's web estimate.
19. **Human effort of about 8 hours in total.** These are my estimates, not measured times.

---

## 3. Question 1: what each kind of check looks like

### 3.1 Overview

Times are observed job durations in GitHub Actions in December 2026.

| Check | Exists today | Missing for sync | Where and how long |
|---|---|---|---|
| Server integration | Jest and supertest on real Postgres and Redis, one database per Jest worker (`server/src/setup-tests.ts:26`). 129 test files | Two connections racing, two accounts, deletion race, erasure scan | `ci-build-deploy`, "Run tests": about 6 min 35 s, of which Jest 5 min 45 s |
| Mobile unit and data | 368 test files. Migrations and simple repositories run on real SQLite | Repositories that use `db.transaction` still use a fake database (`mobile/src/test-support/drizzle-sqlite.ts:13`) | `ci-mobile`: 2 shards of 99 to 160 s; three time zones in 219 to 307 s |
| Web unit | Vitest, 34 test files | Session handling in the web server, record editing | "Web static": 84 to 107 s, tests 33 s |
| Web components | Storybook with play functions and accessibility checks, 19 stories | Signed-out, signed-in, paused, expired and conflict states | "Web Storybook": 67 to 76 s, tests 22 s |
| Web browser | Playwright, 3 specs, production build, **fake backend** (`web/playwright.config.ts:33`) | Real server, real sign-in, two contexts | "Web E2E": 67 to 78 s, tests 14 s |
| Sync simulator | Nothing. `fast-check` is not in the workspace | All of it (R06 section 5) | Target: under 2 min per pull request |
| Contract, server | CI regenerates `openapi/openapi.json` and fails on a difference (`.github/workflows/ci-build-deploy.yml:622-633`) | A list of breaking changes against the released contract | Inside "Run tests" |
| Contract, mobile | CI regenerates the client and fails on a difference (`ci-mobile.yml`, static job) | Nothing | About 60 s |
| Contract, web | Client in `openapi/javascript`, built by hand with `build.sh` | **I found no drift check** | None |
| Old clients | Nothing | Recorded requests from the Flutter app, v4.0 and each later release | Cheap, inside the server tests |
| Phones | Maestro, 3 journeys, one device (`mobile/.maestro/`) | Sign-in, two devices, and a green baseline | Nightly only: Android 26 to 36 min, iOS 44 to 54 min |
| Load | `npm run perf:load-test` boots the real server on a local database (`server/src/scripts/perf/load-test.ts:744`) | A sync scenario | By hand |

A full `ci-build-deploy` run takes 9 to 11 minutes, and `ci-mobile` takes 3 to 5.

**Preprod does not wait for tests.** Images are pushed on main straight away (`.github/workflows/ci-build-deploy.yml:464`, `:534`). A broken sync endpoint can reach preprod before its tests finish. That is fine for preprod. It means "it is on preprod" proves nothing.

### 3.2 Server integration tests

The harness is good: a real database, factories, and `createTestApp`. Sync needs these additions:

- **Races with real connections.** Two pushes to the same account, a push during account deletion, and a retention run during an attach.
- **Isolation.** Every route, called with account B's token and account A's ids. Generate this test from the route list, so that a new route is covered by default.
- **Erasure scan.** It fails when a new table has an account column and no deletion rule. Tasks has one that we can copy.
- **Everything off.** Turn every sync switch off and run the anonymous journey (R08 section 5.8).
- **Tokens.** Sign them with a local key. Keycloak is not needed here (R05 section 10.4).

### 3.3 Mobile tests with real SQLite

OBSERVED: the test helper uses Drizzle's asynchronous `sqlite-proxy` driver. The app uses the synchronous `expo-sqlite` driver (`mobile/src/db/index.ts:50`). Transactions with synchronous writes therefore cannot run in the helper, and those repositories "stay on fake-db". Eight files are affected, including calendars, personal events, checklists and reset. **These are the files where an outbox row must be written in the same transaction as the change.**

I tested a way out. This adapter makes Node's built-in SQLite look like the part of `expo-sqlite` that the shipped Drizzle driver uses:

```js
export function expoLike(database) {
  return {
    prepareSync(sql) {
      const st = database.prepare(sql)
      return {
        executeSync(params) {
          if (st.columns().length > 0) {
            st.setReturnArrays(false)
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => st.all(...params),
              getFirstSync: () => st.get(...params) ?? null,
            }
          }
          const r = st.run(...params)
          return {
            changes: Number(r.changes),
            lastInsertRowId: Number(r.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          }
        },
        executeForRawResultSync(params) {
          st.setReturnArrays(true)
          return { getAllSync: () => st.all(...params) }
        },
      }
    },
  }
}
```

| Experiment (OBSERVED, plain Node, outside the repository) | Result |
|---|---|
| Apply all 8 committed migrations | Works. Open plus migrate: 0.45 ms |
| Two writes in one `db.transaction` | Both are saved |
| Throw inside the transaction | Both are rolled back |
| UNIQUE failure on the second statement | The first is rolled back |
| 500 scripts of 60 commands on 3 devices, 2 writes and 1 read each | 7.8 s |

So R06's budget, 500 scripts in under 2 minutes, is realistic for the client side.

Limits: I ran it in plain Node, not yet in Jest. It is not the phone's own SQLite build. The change listener that refreshes screens is not covered. I did not measure the server side of the simulator.

### 3.4 The simulator as a shared test

Keep R06's design, and fix where it lives and how it runs:

- **Place.** One workspace package that holds the record rules, the model and the command generators. The mobile and server tests both import it.
- **Pull requests.** The real client code on the adapter above, with an in-memory server. Fixed seeds plus one random seed, which is printed.
- **Nightly.** The same scripts against the real NestJS server on Postgres, plus the long run.
- **Failures.** `fast-check` prints the seed, the path and a `replayPath`. All three are needed to replay a failing model run (Context7, `/dubzzz/fast-check`). Commit each failure as a permanent test.
- **Proof that it can fail.** The simulator ticket is done when the planted bugs of R06 section 5.5 that apply so far are all found.

### 3.5 Contract and old-client tests

- **Web client drift.** Add the check the mobile client already has: regenerate, then `git diff --exit-code`.
- **Breaking changes.** Compare the new `openapi.json` with the one from the production tag. Fail on a removed route, a removed field or a new required input. NOT CHECKED: which tool to use.
- **Replay.** Store real request and response pairs per released version, with no personal data. Replay them against today's server and check status and required fields. Start with the Flutter app and v4.0. **Record them before sync work begins**, because that is the behaviour we promise to keep.
- **Forward test.** Send an old client an unknown collection, an unknown field and an unknown error code. It must keep all three without crashing (R06, property P12).

### 3.6 Phones, two devices and a browser

**OBSERVED state of the nightly device run.** In the last 100 runs since 2026-10-12, 26 passed, 70 failed and 4 were cancelled. The last pass was on 2026-11-16. On 2026-12-21, iOS failed the first journey on `E2E Imported Lecture`. Android passed the first journey and failed the second on `Add an event`. The third never ran. I did not look for the cause.

**Rules to respect.** The device run is "not a pull-request gate" (`.github/workflows/ci-mobile-e2e.yml:3-4`). More than five top-level journeys needs an owner decision (`mobile/e2e/README.md:117-118`). Three exist, so there is room for two: "sign in and see my data" and "sign out and choose".

**Two devices.** Maestro can split or repeat flows over several devices. I found no documented way for one flow to drive two devices that react to each other ([Maestro docs](https://docs.maestro.dev/maestro-flows/flow-control-and-logic/specify-and-start-devices)). INFERRED approach:

1. A script runs flow A on emulator 1, then waits until the API shows the change.
2. It runs flow B on emulator 2 and checks the screen.
3. It checks a Playwright page signed in to the same account.

Keep one such script. The simulator covers the combinations. The device run only proves that the parts are connected.

**Agents and simulators.**

- This repository configures Argent for driving devices (`.mcp.json`). On this machine it listed two Android emulator images and no iOS device.
- The sister app's agents rent iPhone simulators and Android emulators on a Mac mini through a tool called Simlock. It is the only iOS path I found for agents. It is not configured here, and the sister app's own notes record blocked devices on it.

### 3.7 What an agent without a real iPhone cannot prove

| Cannot be proven | Closest agent check | Who does it |
|---|---|---|
| Apple's sheet inside the sign-in window, and Hide My Email | Fake Apple realm; Apple's web page on preprod | Owner, about 15 min |
| Keychain after reinstall, and after an iCloud restore to a new phone | Unit tests that simulate "old token, empty database" | Owner, with a second iPhone |
| Update from the live Flutter app | Legacy import tests | Owner. Already step 5 of the cutover |
| iOS killing the app in the background | Simulator crash commands; force quit on a simulator | Owner, a day of normal use |
| Real push and widget refresh after a pull | Tests of the calls; Android emulator | Owner |
| An over-the-air update reaching a TestFlight build | Fingerprint comparison in CI | Owner. Already step 6 of the cutover |
| Real Google sign-in with 2-step verification | Fake Google realm | Owner |
| Mail landing in a real inbox, including Apple relay | Mailpit; SES test workflow | Owner reads four inboxes |

**Rule for tickets:** the pull request must list what was not proven, with the owner check that will prove it. Collect these checks in one list, so that the owner does two sessions and not twenty.

---

## 4. Question 2: environments and setup

### 4.1 Local sign-in with `pnpm worker up`

**OBSERVED today.** The stack is Postgres and Redis (`worker.config.mjs:13`). There is no Keycloak and no mail catcher.

**OBSERVED limits of `worker-env` 2.0.0.**

- It creates and cleans up `postgres`, `mongo`, `redis` and `typesense` resources only.
- It can run setup steps, but has no teardown step.
- It has no optional services and no `--auth` option.
- It reads the shared compose file from the default branch, and never recreates a running shared container.

R05 section 10.4 proposed one realm per checkout and `pnpm worker up --auth`. Neither fits these limits without changing `worker-env`. Realms from deleted checkouts would pile up.

**Recommendation: one shared realm.**

| Part | Content | Precedent |
|---|---|---|
| Keycloak and Mailpit | Added to `server/docker-compose.worker.yml`, on ports reserved for TimeCalendar | `<sister-app>/docker-compose.yml:30-45`, `tasks/docker-compose.yml:29-33` |
| Realm `timecalendar` | Imported from a file in this repository | `tasks/keycloak/realm-export.json` |
| Web client | Redirect `http://*`, so that every `*.localhost` origin works. **Local file only, never in Terraform** | The sister app and Tasks |
| Mobile client | Redirect `fr.samuelprak.timecalendar.dev://oauth/callback` or the scheme the plan picks | The sister app's mobile client |
| Fake Google and Apple | Second realm `timecalendar-providers`, connected as two OIDC providers named `google` and `apple` | The sister app does the same with a second local realm |
| Users | `alice` (has data), `bob` (empty), `carol` (unverified email), with known local passwords | The sister app and Tasks |
| Realm changes | An idempotent script that previews first, run as a setup step | `tasks/keycloak/configure-realm.mjs` |

Details that will otherwise cost a day:

- **One address for everybody.** The browser, the server and the phone must see the same issuer. Use a fixed `KC_HOSTNAME` on `localhost`. The token, user info and key addresses that Keycloak calls itself must use the port inside the container. The sister app's local setup shows both.
- **Android emulator:** `adb reverse` for the Keycloak port, as already done for the backend.
- **Separate accounts per test.** The realm is shared but each checkout has its own database. Each automated test registers its own unique user. Seed scripts must not assume that `alice` is new.
- **A branch that changes the realm** runs its own compose project on its own ports (`.claude/rules/worker-env.md`).
- **The fake realm does not prove Apple.** Real Apple sends the name only once, may hide the email, and has its own token rules. Test the patched extension on preprod.

NOT CHECKED: memory used by one more Keycloak on the development machine.

### 4.2 Preview and preprod

**OBSERVED.** I found no per-pull-request web or server environment in the workflows. What exists:

- **Preprod.** API at `preprod-api.timecalendar.app`, web at `preprod.timecalendar.app`, updated on each push to main.
- **Mobile preview channel.** Builds go to TestFlight and Play `internal`. An update can be published from any branch or pull request (`mobile/RELEASES.md:69`). Preview builds use preprod by default and can switch to production (`mobile/src/config/backend-environment.ts`).
- **Warning.** A preview build shares the store identity, so installing it replaces the public app.

**How a reviewer signs in.**

| Reviewer | Environment | How |
|---|---|---|
| Agent, API only | Preprod | Token by password grant. The realm module allows it for "preprod e2e only" (`platform/terraform/modules/providers/keycloak/app-realm/variables.tf:70`) |
| Agent, browser | Local | Seeded user or fake Google |
| Agent, browser | Preprod | New email account; reads the mail in the platform's Mailpit |
| Owner, phone | Preprod | Preview build; own Google or Apple account |
| Owner, phone, unmerged work | Preprod | Preview update from `#PR`. The server part must already be on main |
| Apple and Google reviewers | Production | Dedicated email and password account with sample data |

`platform/.github/workflows/<sister-app>-preprod-signup-journeys.yml` is a ready model for an automated sign-up journey on preprod. It runs on demand, and it cleans up its accounts.

**The issuer must follow the backend switch.** A preview build can move between preprod and production. Key the token, the cursor and the outbox by environment (R05 section 10.4).

**One correction to R05 section 16.2.** Google's test-user list does not protect preprod. Projects that ask only for name, email and profile are exempt: users "do not need to be in the trusted user list", and the 7-day expiry does not apply ([Google](https://support.google.com/cloud/answer/15549945)). This is convenient, but anyone who finds the preprod sign-in page can use it.

### 4.3 Who creates the realms, and through which pull requests

Agents can do this. A pull request in `platform` shows the plan, and a merge applies it (`terraform-plan-keycloak-lyrolab.yml`, `terraform-apply-keycloak-lyrolab.yml`). The rule that only the owner may merge shared Keycloak changes was removed in platform #480.

**Care is needed.** This Keycloak serves every Lyro Lab product, in preprod and in production. A broken image breaks sign-in for all of them.

| # | Repository | Pull request | Depends on |
|---|---|---|---|
| 1 | timecalendar | Login theme package, published as an image | None |
| 2 | keycloak | Apple provider and TimeCalendar theme in the image; version from R05 section 15 | 1 |
| 3 | platform | New image tag, with the rehearsal from `docs/runbooks/lyrolab-keycloak-upgrade.md` | 2 |
| 4 | platform | `app-realm` module: Apple input, mobile client, session lengths. The module has none of these today | None |
| 5 | platform | `timecalendar.tf`, realm `timecalendarpreprod`, mail to Mailpit, no Google or Apple yet | 3, 4 |
| 6 | platform | Host `sso.timecalendar.app`: DNS and ingress. Copy #474 and #475, and read #348, which fixed the ingress of #344 | None |
| 7 | platform | SES identity, DKIM, SPF and bounce domain for `mail.timecalendar.app` | None |
| 8 | platform | `timecalendar` option in the workflow that seals the account deletion secret (`prepare-quest-account-deletion.yml`). No person sees the secret | 5 |
| 9 | platform | Preprod server values: issuer, audience, switches | 5, 8 |
| 10 | platform | Google and Apple on preprod | 6, human steps |
| 11 | platform | Alerts, dashboard, probe (section 8) | Server metrics |
| 12 | platform | `BACKUP.md`, dump to a second place, restore drill workflow | None |
| 13 | platform | Realm `timecalendarproduction` and production values, everything switched off | 5 to 10 proven |

Lesson from Tasks: the realm change was merged and applied before any code that reads it, and each ticket kept a fallback. No code ticket had to wait for a console.

### 4.4 Full operational setup list

"Human time" is active time, INFERRED. Waiting is shown separately. "Early" means it can be done well before the code.

**Steps that need a person**

| # | Step | Who and where | Unblocks | Human time | Early? | API or Terraform instead? |
|---|---|---|---|---|---|---|
| H1 | Confirm `sso.timecalendar.app` and the sender `noreply@mail.timecalendar.app` | Owner, decision | Everything below | 5 min | **Yes, first.** Addresses are copied into Apple and Google | No |
| H2 | Decide whether the two native pieces go into v4 | Owner, decision | Release plan | 10 min | **Yes, urgent** | No |
| H3 | Enable Sign in with Apple on the App ID | Account Holder or Admin, Apple Developer | H4, H5 | 10 min | Yes, but not in the days around a v4 build, because profiles may need renewal | **Yes.** `bundleIdCapabilities`, type `APPLE_ID_AUTH` |
| H4 | Two Services IDs, with domain and return addresses | Same | Apple on preprod and production | 20 min | Yes, after H1 | No. Not in the API |
| H5 | One Sign in with Apple key. It downloads once; store it in the vault | Same | Same | 10 min | Yes | No. Not in the API |
| H6 | Register the sender for Apple's private relay | Same | Mail to hidden addresses | 10 min | After SPF is live | No. Not in the API |
| H7 | Two Google projects | Terraform | H8 | 0 to 10 min | Yes | **Yes.** `google_project`, as in `platform/terraform/envs/gcp-bootstrap/<sister-app>-mobile.tf` |
| H8 | Google branding, audience, and one web client per project | Project owner, Google Cloud | Google sign-in | 40 min | Yes, after H1 | No supported way found |
| H9 | Prove domain ownership and ask for brand verification | Same, plus Search Console | Our name and logo on Google's page | 20 min, then about 2 to 3 business days | Yes, once the privacy page is live | Partly. The Site Verification API can do the domain part |
| H10 | Put provider secrets in GitHub | Owner or an agent with the vault tool | Preprod and production realms | 15 min | After H5 and H8 | Partly |
| H11 | SES access key, turned into an SMTP password and stored | AWS admin | Production mail | 15 min | Yes | Domain and DKIM yes. The key is made by hand, as for the sister app |
| H12 | Test mail to iCloud, Gmail, Outlook and an Apple relay address | Owner reads; the workflow sends | Production sign-up | 20 min | After H6 and H11 | Sending yes (`<sister-app>-ses-test-send.yml` as model) |
| H13 | Allow the Keycloak repository to read the theme package | GitHub package settings | Image build | 5 min | After the package exists | NOT CHECKED |
| H14 | Privacy policy and account deletion page: approve the text | Owner; agents write | Stores, H9 | 45 min | Yes | No, legal text |
| H15 | App Store privacy answers and review notes | App Store Connect | v4.1 submission | 30 min | Draft early, enter with the build | Notes and demo account yes. Privacy answers no |
| H16 | Play data safety, deletion address, app access | Play Console | Play release | 30 min | Same | Partly. NOT CHECKED in detail |
| H17 | Tester groups | TestFlight and Play | Beta | 15 min | Yes | TestFlight yes, through `betaGroups` |
| H18 | First device session: R05 section 17, seven checks | Owner, iPhone and Android | Account screens | 60 min | As soon as preprod has Apple | No |
| H19 | Second device session: section 3.7 | Owner, two iPhones ideally | Release | 90 min | No, needs the candidate | No |
| H20 | Submit, and widen the release | Owner (`mobile/RELEASES.md:25`) | Students | 30 min | No | Rule: human only |

Total: about 5 hours of setup and approvals (H1 to H17), then 3 hours on devices and release (H18 to H20). H1, H2, H5, H7, H8, H11, H14 and H17 can start now.

**Steps an agent can do**

| # | Step | Where | Unblocks | Early? |
|---|---|---|---|---|
| A1 | DNS for the login host and the sender domain | Terraform `platform/terraform/envs/infra`. The Cloudflare token already covers this domain | H4, H6, H8 | Yes |
| A2 | SES domain, DKIM, bounce domain | Same, following the `<sister-app>-*-ses.tf` files | H6, H11 | Yes |
| A3 | Keycloak image, module inputs, preprod realm | Section 4.3, rows 1 to 5 | All sign-in work | Yes |
| A4 | Seal the deletion secret | Section 4.3, row 8 | Account deletion | After A3 |
| A5 | Demo account with sample data, excluded from clean-up | Production, by a script | Review | After the production realm |
| A6 | Alerts, dashboard, probe | Section 8 | Beta | Yes |
| A7 | Backup and restore drill | Section 9 | Beta | Yes |

**Evidence for "not in the API".** I read Apple's published App Store Connect specification, version 4.6.1 ([download](https://developer.apple.com/sample-code/app-store-connect/app-store-connect-openapi-specification.zip)). It has capabilities, beta groups and review details, including demo account fields. It has no endpoint for Services IDs, Sign in with Apple keys, relay senders or privacy answers.

**Evidence for Google.** Terraform's `google_iam_oauth_client` is for workforce identity, not for consumer sign-in ([Google](https://docs.cloud.google.com/iam/docs/workforce-manage-oauth-app)). "Console only" is INFERRED: I found no explicit statement. Brand verification is listed as 2 to 3 business days, with no guarantee ([Google](https://support.google.com/cloud/answer/13463817)).

---

## 5. Question 3: gating, beta and the off switch

### 5.1 What exists

| Mechanism | State (OBSERVED) | Use for sync |
|---|---|---|
| `feature_flag` table | Works now. Changes reach servers within seconds. Never throws | **Yes**, for the switches |
| Flipt | Wired, but off in production (`platform/kubernetes/.../timecalendar-production/values.yaml:127-129`) | Later, for history and a screen |
| `GET /feature-flags/evaluate` | Public. **No mobile or web code calls it** | Not directly: it knows nothing about versions |
| Build-time constant | Possible | Not needed |
| Client version in requests | **None** | Add it now |
| Server capability answer | None here. The sister app has one (#1170) | **Yes** |

Flipt limit: percentage rollouts are unsafe without a stable key per person. Signed-out students have none.

### 5.2 Recommended design

**One public endpoint**, for example `GET /v1/client-configuration`. The app calls it at start and keeps the last answer.

- Input: a version header such as `TimeCalendar/4.1.0 (ios; build=57; channel=production; sync=1)`.
- Output: sign-in offered or not, sync state (`on`, `read-only`, `paused`), and update advice (`ok`, `advised`, `required for sync`).
- Source: the `feature_flag` table for switches, and one configuration value for the minimum version.

The sister app does this (#1170) in 42 files, with a 60-second cache and HTTP 426 for refused versions. Two changes are needed for TimeCalendar:

1. **Never block the app.** An old version loses sync, never the timetable.
2. **The endpoint is a hint.** The sync routes check the same switches themselves, because the hint may be out of date.

**Sign-in is visible only when both are true:**

1. `nativeApplicationVersion` is at least the first version reviewed with sign-in. The app already reads this value (`mobile/src/features/about/data/application-info.ts:34`).
2. The server says sign-in is offered.

If the app has never received an answer, it hides sign-in. Someone already signed in always keeps their account screen, sign-out and delete.

**Why the native version check matters.** OBSERVED in `@expo/fingerprint` 0.22.0, the version locked by this repository: the default `balanced` preset ignores the app version. So 4.0.0 and 4.1.0 get the same runtime if their native parts are the same. A production update published from main then reaches both. Without the check, v4.0 would gain accounts that its reviewer never saw.

### 5.3 What the store rules say

Quotes from the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

| Rule | Text | Meaning here |
|---|---|---|
| 2.3.1(a) | "All new features, functionality, and product changes must be described with specificity in the Notes for Review [...] and accessible for review." | Sign-in must be **on** for reviewers, and described |
| 2.5.19 | "Don't include any hidden, dormant, or undocumented features in your app; your app's functionality should be clear to end users and App Review." | No secret gesture, and no long-dormant sign-in in a public build |
| 2.5.2 | Apps may not "download, install, or execute code which introduces or changes features or functionality of the app" | No sign-in by over-the-air update |
| 2.1(a) | "include demo account info (and turn on your back-end service!) if your app includes a login" | Server switches on **before** submission |
| 5.1.1(v) | Account deletion inside the app, and a way to revoke social credentials | Deletion works from the first build |

**Which rule is which:** hidden features are in 2.5.19. Rule 2.3.1(a) covers describing every change to the reviewer.

**Is it a problem to ship `expo-secure-store` in v4.0 without using it?** INFERRED: low risk. It is a library, not a feature that a person could find. The sign-in JavaScript is different: it would sit unused in v4.0 after any update from main. Keep that period short, and state nothing false in the review notes.

**Google Play** allows JavaScript run in an interpreter, as long as it does not break other policies ([policy](https://support.google.com/googleplay/android-developer/answer/9888379)). Reviewer access must be "accessible at all times, reusable, and valid regardless of user location" ([help](https://support.google.com/googleplay/android-developer/answer/15748846)).

**Files that must change in the same pull request as visible sign-in:** `mobile/store/review-notes.md`, whose first note says "has no account, no sign-in" (line 7) and whose personal events note says "on the device only" (line 11); `app-privacy.md`; `data-safety.md`; and their test, `store.test.ts`.

### 5.4 Running a small beta

| Stage | People | Build | Server | Leave the stage when |
|---|---|---|---|---|
| 1. Preprod | Owner and agents | Preview channel | Preprod | The 7 device checks pass; simulator green for 7 nights |
| 2. Internal | Owner, a few friends | 4.1 candidate, TestFlight and Play `internal` | Production, sign-in on | Rehearsals done; 2 weeks without a lost record |
| 3. External | 50 to 200 students who asked | Same candidate | Production | 2 weeks, all six alerts quiet |
| 4. Public | Everyone, staged | Same version | Production | No limit |

- **No allowlist is needed.** Only testers have version 4.1, so the version check is the gate.
- **Limits fit.** TestFlight allows 100 internal and 10,000 external testers, builds last 90 days, and the first external build is reviewed ([Apple](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/)).
- **Recruiting must respect "no nudges".** Use a page or a message to people who asked for sync, not a banner in the app.
- **Beta data is real data.** Everything R08 marks BETA must be ready before stage 2.
- **Second limit at launch.** `cloud-sync-signups-enabled` can stop new accounts without touching existing ones. When it is off, hide the sign-up option.

### 5.5 Switching sync off, and old versions

Use the switches in R08 section 5.8. What each app then does:

| App | Sync paused | Minimum version raised |
|---|---|---|
| Flutter (today's public app) | No effect. It never calls sync | No effect |
| v4.0 | No effect | No effect |
| v4.1 or later, signed out | Sign-in hidden | Sign-in hidden, or "update first" |
| v4.1 or later, signed in | Everything works locally. Changes wait. One quiet line on the account screen | Same, plus "update to resume sync" |
| Web, signed in | **Different: web has no local copy.** Show the last data as read-only, or say that saving is paused | Not applicable. Web is always current |

Four behaviours must be right in the first public version:

1. Any answer the app does not understand means "wait and try later". It never means sign out, wipe or drop a change.
2. Retries use random delay and growing waits, and they respect `Retry-After`.
3. After 30 days paused, the queue is still intact and has a size limit with a clear message.
4. `401` starts one refresh. A `5xx` from Keycloak is an outage, not an expired session.

---

## 6. Question 4: release order

### 6.1 The constraint

OBSERVED:

- v4 is not public yet (`mobile/RELEASES.md:3`).
- An update only reaches builds with the same native fingerprint (`mobile/RELEASES.md:30`).
- Production updates are published from main (`mobile/RELEASES.md:71`).
- The parts sign-in needs are few. `expo-auth-session` 58.0.20 has no native code. `expo-web-browser`, `expo-crypto` and `expo-application` are already in the app. **Only `expo-secure-store` and the second URL scheme are native.** Both change the fingerprint.

| Option | v4.0 users can get urgent fixes from main | Cost |
|---|---|---|
| A. Native parts in v4 before submission (**recommended**) | Yes, during the whole sync project | A new v4 candidate; any evidence tied to the old one must be repeated (rule 6 in `mobile/RELEASES.md`) |
| B. Native parts on main only when 4.1 is nearly ready | Yes, until that day | Phone sign-in cannot be merged or tested on the preview channel for weeks |
| C. Native parts on main right after v4 ships | **No** | Each v4.0 fix needs a full store build and review |

If v4 is already submitted when this is read, choose B and keep the native change on one branch.

For option A, set `configureAndroidBackup: false`. The app has its own backup rules, and the plugin would otherwise add its own (R05 section 8.4). Also check that the plugin does not add an unused Face ID text to the app.

### 6.2 What can merge now, and what must wait

| Can merge to main now | Why it is safe |
|---|---|
| Server: calendar `missing` list | Adds a field. Useful without sync |
| Server: accounts, deletion, links, records, all switched off | New routes and tables only |
| Client version header, mobile and web | Very small. **Best before v4.0 ships** |
| Test tools: SQLite adapter, simulator, web contract check, recorded old clients | Tests only |
| Platform: realm on preprod, DNS, SES, alerts, backups | Nothing visible |
| Web: hidden events, personal events and checklists stored in the browser | No account needed |
| Shared rules package (R03 section 6.3, step 1) | Existing test suites guard it |

| Must wait | For what |
|---|---|
| Moving hidden events and exam marks to SQLite, tombstones, checklist order (R03 section 6.3, steps 2 to 5) | v4.0 public and stable, for example two weeks of quiet crash reports. These change real student data, and any urgent fix from main would carry them |
| Sign-in screens reachable on the production channel | The 4.1 store build |
| Changed store texts and privacy answers | The same build |
| Enabling the Apple capability | Not in the days around a v4 build |
| Production realm open for sign-up | Rehearsals (section 9) |

**Check before all of this.** Production runs server commit #693 of 2026-12-11. Five later server changes wait for promotion, including #706 on privacy and retention (OBSERVED in the platform values). Promote those first, so that the first sync promotion contains only sync.

### 6.3 Order

1. **Now, before v4:** decide H2. Add the native parts and the version header. Record old-client requests. Promote waiting server changes.
2. **During the v4 cutover:** test tools, preprod realm, server accounts and deletion, server links, server records. Everything stays off.
3. **v4.0 stable:** mobile data refactors, then phone sign-in and sync, tested on the preview channel against preprod.
4. **Production, dark:** promote the server with switches off. Create the production realm. Run the rehearsals.
5. **4.1 candidate:** switches on, internal beta, external beta, store review, staged release.
6. **Web accounts:** sign-in, calendars, then records. Web can go back in minutes and needs no store.

Rules for every step:

- **Server first, then clients.** The server must accept both the old and the new form for as long as old apps exist.
- **Migrations only add.** The server runs them at start (`RUN_MIGRATIONS`), so a rollback means old code on the new tables. On phones, an update rollback cannot undo a migration.
- **Server and web share one image tag**, so they are promoted and rolled back together (`platform/docs/runbooks/timecalendar-production-promotion.md`).

---

## 7. Question 5: sizes and slices

### 7.1 Evidence

I measured merged commits since 2026-09-15, without lock files and generated code. "Rework" means that a `fix` commit touched the same source files within 14 days. It is a rough signal: a busy file is counted even when the fix is unrelated.

| Changed lines outside tests | TimeCalendar | The sister app | Tasks |
|---|---|---|---|
| Up to 300 | 23% (21 changes) | 20% (149) | 4% (41) |
| 300 to 800 | 42% (38) | 43% (157) | 6% (64) |
| 800 to 1,500 | 42% (33) | 57% (156) | 18% (86) |
| 1,500 to 3,000 | 40% (25) | 54% (164) | 20% (60) |
| 3,000 to 6,000 | 37% (8) | 66% (50) | Not measured |

Quest shows 47% to 66% in every band. The median change is about 1,000 to 1,300 lines in all four repositories, tests included.

**What I read from this:**

- **Agents deliver about 1,000 lines routinely.** Size alone does not predict trouble above 300 lines.
- **Planning does.** Tasks used planned tickets, one owner per file in each wave, and browser tests on a real backend. Its rework is a fraction of the others.
- **The best comparison is the Tasks accounts project.** 19 tickets went from plan to merged in about 36 hours. Tickets had 183 to 2,754 lines of code, with a median near 1,050 and about as many test lines. Closing checks found one bug, fixed in 5 lines.

**What needed rework:**

| Pattern | Examples |
|---|---|
| Gestures, layout, keyboard, scrolling | TimeCalendar's calendar audit passes; the home screen, redesigned several times |
| Cold start, deep links, returning to the app | The sister app's mobile fix list. **Sign-in lives exactly here** |
| Parallel pull requests that share files | Main broke in TimeCalendar #600, #607, #609, #612, #689, #703 |
| Infrastructure paths missing on a new host | platform #344, fixed by #348 |
| Server work with clear rules | Little: #661 and #652 needed one small follow-up |

**Large examples.** The sister app's phone sign-in was one pull request of 85 files and 4,751 added lines. Its sign-in gate needed a later fix (#1229). I would split it.

### 7.2 How to slice

- **Target 300 to 1,200 lines outside tests**, and never above 2,000 without a reason. Tests come in the same pull request.
- **One outcome per slice, usually 2 to 5 pull requests:** server, then phone, then web.
- **Exclusive files in each wave.** Navigation, the database schema, translations and the OpenAPI file are shared. Give each to one ticket at a time.
- **Update from main and run checks again before each merge.**
- **Separate logic from screens.** Sync logic can be proven by tests. Screens need device checks and more rounds.
- **Finish each slice with its proof**, not with "code merged".

| Slice | A student can then... | Proof | PRs (INFERRED) |
|---|---|---|---|
| 0. Safety net | See no change | Adapter in Jest; web contract check; recorded old clients; device run green for 5 nights | 4 to 5 |
| 1. Missing calendars | Understand why a calendar stopped updating | Server and phone tests | 2 |
| 2. Account skeleton | Sign in, see the account, sign out, delete it (preprod) | R05's 7 device checks; deletion drill | 7 to 9 |
| 3. My calendars | Open a new phone and find the timetable | Two emulators; deletion and retention guards | 4 |
| 4. First record type: hidden events | Hide on one phone and see it hidden on the other | Simulator finds the planted bugs | 4 to 5 |
| 5. Personal events | Edit two different fields on two phones and keep both | Simulator with fields; clock tests | 2 to 3 |
| 6. Checklists | Tick and reorder on two phones | Simulator with order and undo | 2 to 3 |
| 7. Subject settings and exam marks | Find colours, notes and exams again | Same | 2 |
| 8. First merge and sign-out choices | Add, keep or remove without surprise | R06 cases A1 to A9 and B1 to B5 | 3 |
| 9. Web without an account | Hide events, add events and checklists in the browser | Storybook and Playwright | 4 to 5 |
| 10. Web with an account | See the same data in the browser | Real-server browser test, two contexts | 3 to 4 |
| 11. Operations and launch | Rely on it | Section 9 list | 4 to 5 |

Total: about 41 to 50. **Slice 2 goes early**, because it can still change the design. Slices 0, 1 and 9 do not depend on accounts and can run beside the v4 work.

---

## 8. Question 6: observability and support on day one

### 8.1 What exists

- One TimeCalendar folder with four dashboards, and **no alert** (`platform/terraform/envs/observability/timecalendar.tf`, 40 lines).
- Email delivery for that folder already works (`contacts.tf:118`).
- Server metrics and traces are already exported (`OTEL_ENABLED`).
- Sign-in probes exist for the sister app (`.../observability/vmagent/values.yaml:55-74`), none for TimeCalendar.
- **The shared Keycloak's own metrics are not collected.** The rule keeps only two other namespaces (same file, job at line 179). A probe is therefore our only signal for sign-in.

### 8.2 The smallest set

**Alerts**

| # | Alert | Start value | Level |
|---|---|---|---|
| 1 | Sign-in page unreachable | Realm discovery probe fails for 5 min | page |
| 2 | Sync failing | Server errors above 5% for 15 min, at least 20 requests | ticket |
| 3 | Sync down | Server errors above 50% for 10 min, at least 20 requests | page |
| 4 | Account deletion stuck | Oldest pending deletion above 1 hour | ticket |
| 5 | Backup too old | Last good dump older than 26 hours | ticket |
| 6 | Records refused or reset | `invalid`, `quota_exceeded` or reset counts above a small floor for 30 min | ticket |

Alert 6 is the one most likely to catch a data bug. Pausing on purpose must not trigger alerts 2 and 3: count `SYNC_PAUSED` as its own outcome. R04 starts alert 2 at 2% and R08 at 5%. I use 5%, because a small beta has few requests.

**Metrics:** `sync_requests_total` (outcome, platform, client version group), `sync_duration_seconds`, `sync_changes_total` (collection, status), `sync_resets_total` (reason), `sync_accounts`, `account_deletion_pending_age_seconds`, and `sync_client_protocol_total`. Never use an account id, email, token or web address as a label.

**Logs:** one line per sync request with request id, outcome, counts per collection, client version, duration and a **hashed** account reference. No text written by a student.

**Dashboard "Cloud sync", one page:** state of each switch, requests by outcome, p95, changes by collection and status, accounts created and deleted, client versions, oldest pending deletion, last backup.

**Support tools**

| Tool | Does | Form |
|---|---|---|
| Account lookup | Email in; account state, last sync, counts per collection, client version and last error out. **Never content** | Server command, run by a protected platform workflow |
| Block and unblock one account | Stops a loop or abuse | Same |
| Retry a deletion | Restarts a stuck deletion | Same |
| Copy support code | On the account screen. Gives the hashed reference and last error code | App |
| Three prepared answers | "My notes disappeared", "I cannot sign in", "Delete my account" | Runbook |

Commands run through a workflow leave a record of who ran what. No support screen has to be built or protected.

### 8.3 Where each one is configured

| Item | Place |
|---|---|
| Metrics and logs in code | `server/src/modules/...`, through `@lyrolab/nest-shared` |
| Alert rules | `platform/terraform/envs/observability/timecalendar.tf`, using the shape in `<sister-app>.tf:95-190` |
| Dashboard | JSON beside the four existing ones, listed in `timecalendar.tf` |
| Delivery | Nothing to do if the alert is in the TimeCalendar folder |
| Sign-in probe | `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/observability/vmagent/values.yaml` |
| Switch defaults | `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-*/values.yaml` |
| Support workflows | `platform/.github/workflows/`, on the model of `inventory-<sister-app>-keycloak.yml` |
| Backup note | `BACKUP.md` in the production folder, required by `platform/docs/backup-strategy.md`. **Missing today** |
| Runbooks | `platform/docs/runbooks/` |

---

## 9. Question 7: rehearsals before opening to students

All must pass before stage 2 of the beta, except where noted. Each leaves a dated note with the commands, times and result.

**Never stop the shared Keycloak or fill the shared database for a rehearsal.** Preprod and production of every product use the same Keycloak. The TimeCalendar databases also share one cluster (R08).

| # | Rehearsal | Where | How to run it | Pass when |
|---|---|---|---|---|
| 1 | **Restore, the data** | Preprod | New workflow modelled on `<sister-app>-restore-drill.yml`: dump, restore into a scratch database, compare counts per table, clean up. Adapt it to PostgreSQL 14 and to the TimeCalendar cluster | Counts match, time is recorded, scratch is gone |
| 2 | **Restore, the phones** | Local, then the simulator | Copy the database; sync two devices further; put the copy back; change the epoch; sync again | Nothing is missing on either device or on the server |
| 3 | **Same, but forget the epoch** | Local | As above, without the epoch step | The cursor guard catches it, or we know when it cannot |
| 4 | **Account deletion** | Preprod | Create an account with every record type, on two devices and Google. Delete it on one. Scan every table and Keycloak. Bring the second device back | No row left, user gone, second device keeps local data and is signed out |
| 5 | **Deletion with Keycloak failing** | Local | Make the admin call fail for a while, then recover | Alert 4 fires; deletion finishes by itself |
| 6 | **Sign-in outage** | Local, then preprod | Local: stop **your own** Keycloak in your own compose project. Preprod: disable only the `timecalendarpreprod` realm | Nobody is signed out, edits are kept, sync resumes |
| 7 | **Google or Apple outage** | Preprod | Disable one provider in the realm | Email sign-in works; signed-in phones notice nothing |
| 8 | **Sync switched off** | Preprod, then production before opening | Turn each switch off for an hour while two phones are in use. Turn everything off at once | Anonymous use is unchanged; deletion and export work; queues drain without a spike; no false alert |
| 9 | **Load** | Local | Add a sync scenario to `npm run perf:load-test`: 60 requests per second for 10 minutes, three times R04's estimated peak of 21. Then 1,000 clients that return at once after a pause | p95 under 500 ms, no error, connections within the pool, calendar import not slower than the saved baseline |

**Also rehearse once:**

- **Server rollback.** Promote, go back to the previous image on the new tables, and go forward again. Use `deploy-production.yml` with its dry run.
- **Update rollback on phones.** Publish and roll back on the production channel. It is already step 6 of the v4 cutover. Repeat it with a sync migration in the bundle.
- **Keycloak image change.** Use the rehearsal in `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`. Tell the other products.

**Repeat:** the restore drill twice a year and after each change to the record tables. Run the deletion drill after each new collection. R04's erasure scan runs in every pull request.

The platform's own rule fits: "A restore procedure that has never been executed is a hypothesis" (`platform/docs/backup-strategy.md`).

---

## 10. Where the research files disagree

| Topic | Positions | My view |
|---|---|---|
| Local realm | R05: one per checkout. Siblings: one shared | Shared (section 4.1) |
| Last write wins | R04: per record. R06, partly R03: per field | Decide before slice 4. Slice 5's proof needs per field |
| Session length | R05: 365 days. R06: 400. R08: 180 | Any value. It must survive a summer, and one test must cover expiry |
| Google test users | R05: preprod is limited to named testers | Not enforced for our scopes (section 4.2) |
| Sync error alert | R04: 2%. R08: 5% | 5% for the beta |

---

## 11. Observed, inferred, not checked

**Observed:** all code and platform citations; CI durations and results from GitHub; commit sizes; the SQLite experiment; the fingerprint preset in the installed package; the linked vendor pages.

**Inferred:** human times; number of pull requests; beta sizes and durations; low risk of an unused native library; the two-device script; Google clients being console only.

**Not checked:**

- Why the nightly device run fails.
- The SQLite adapter inside Jest, and the cost of the simulator's server side.
- The fingerprint of the real app before and after a version change. I read the rule in the package and did not run it on this project.
- Whether v4 has been submitted since the reference commit.
- Memory cost of a shared local Keycloak.
- Live state of Apple, Google, SES or Play accounts, and any live database or cluster.
- Whether enabling the Apple capability really invalidates current profiles.
- The full text of Play's rules on account deletion. R05 covers it.

---

## 12. What would change my mind

- **v4 is already in review.** Then option B in section 6.1 applies, and the native change waits on a branch.
- **The version bump does change the fingerprint in this project.** Then updates from main cannot reach v4.0 after 4.1, and the native version check becomes a second safety instead of a need.
- **The adapter fails in Jest or behaves differently from a phone.** Then run the transaction tests in an emulator build, and expect slower pull requests.
- **The device run turns out cheap to repair and stable.** Then make one sign-in journey required for sync pull requests.
- **Apple refuses an optional account behind a server switch.** Then sign-in stays on permanently from 4.1, and only sign-up can be paused.
- **`worker-env` gains a teardown step and optional services.** Then a realm per checkout becomes reasonable.
- **The restore drill takes more than two hours.** Then a separate small database for TimeCalendar deserves a new look.
- **Rework in slice 4 exceeds what slices 1 to 3 needed.** Then stop and simplify the protocol before adding collections.

---

## 13. Open questions, each with my default

| # | Question | Who | My default |
|---|---|---|---|
| 1 | Do `expo-secure-store` and the second URL scheme go into the v4 candidate? | Owner | **Yes**, if v4 is not yet submitted |
| 2 | Does v4.0 already send the client version header? | Owner | Yes |
| 3 | Who repairs the nightly device run, and when? | Planner | First ticket of slice 0. If two attempts fail, keep only the first journey |
| 4 | Which URL scheme for local development builds? | Planner | The production scheme with a `.dev` ending |
| 5 | Can TimeCalendar agents use the Mac mini simulators? | Owner | Ask now. Without it, iOS proof is owner only |
| 6 | One device session or two for the owner? | Owner | Two: after slice 2, and on the 4.1 candidate |
| 7 | How long must v4.0 be stable before data refactors merge? | Owner | Two weeks after full release |
| 8 | Is the beta open to unknown students? | Owner | Yes, up to 200 who asked, after the internal stage |
| 9 | Flipt or table for launch? | Planner | Table for the beta. Flipt before public launch only if someone wants the screen and history |
| 10 | Should web accounts wait for mobile? | Owner | Yes for accounts. No for the features that need no account |
| 11 | Who may run the support workflows? | Owner | Owner only at first |
| 12 | Is a small dedicated database worth paying for? | Owner | No. Decide after the first restore drill |
