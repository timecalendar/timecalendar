---
kind: roadmap
status: approved
---

# Roadmap

Four epics, 44 tickets. Version 4.0.0 waits for this project, so the phone, the server and the website are built at the
same time, straight on `main`. [Before version 4](../v4-launch/README.md) holds the four small tickets of the launch itself.

## How the work is cut

1. **Contracts first.** Five short tickets fix what the parts say to each other: the sync format and its stand-in (T50), the
   server's tables and routes (T51), the phone database (T52), a local login server (T53), the shared rules on the phone (T58).
2. **Then everything is built at once, against stand-ins.** A screen, the engine and the server do not wait for each other. Each
   build ticket is proven alone, with the examples of the contracts.
3. **Then five tickets join the parts.** T54 the engine and the real server, T55 two phones in the simple case, T56 two full
   phones, T57 the website, T39 the real login. A joining ticket replaces the stand-ins, settles every difference and passes the
   whole journey.
4. **Then one ticket proves it every night** with two real apps (T40).
5. **What cannot be corrected later is proven by random scripts** (T19, T42, T54) before the first public version.
6. **Everything reaches production switched off.** Opening is a decision of the owner, after delivery.

## Epic order and dependencies

| Epic | Need, and why it is separate | Tickets | Starts when |
| --- | --- | --- | --- |
| [E01](epics/E01-reliable-calendar/README.md) | A calendar that does not lose tasks. Worth doing without accounts | T02 to T05, T08 to T10, T49, T52, T58 | Now |
| [E02](epics/E02-web-parity/README.md) | The website does what the phone does, in one browser. Can be postponed without touching the phone | T11 to T14 | Now |
| [E03](epics/E03-phones-share-an-account/README.md) | An account that joins phones and tablets | T16, T17, T19 to T22, T25 to T30, T34 to T37, T39, T40, T42, T43, T50, T51, T53 to T56 | Now. T55 needs T09 and T10 of E01 |
| [E04](epics/E04-browser-joins/README.md) | The website joins the account. Accounts can open on phones without it | T44, T45, T48, T57 | Now. T57 needs E02 and the server of E03 |

### Order

T03, T04 and T08 are merged.

| Step | Engine and server | Phone | Website | Login, operations, texts | Sign-in setup, with the owner |
| --- | --- | --- | --- | --- | --- |
| 1. Contracts | T50, T51 | T52, T58, T05 | T11 | T53 | The list below |
| 2. Build | T19, T42, T16, T17, T20, T21, T36 | T09, T10, T43, T25, T26, T27, T28, T29, T30 | T12, T13, T14, T34, T44, T45, T48 | T22, T37, T02, T49, T35 | The list below, and what the other threads hand over |
| 3. Join | T54 | T55, then T56 | T57 | | T39 |
| 4. Prove | | T40 | | | |

A ticket starts as soon as the tickets in its own "Depends on" are merged. It never waits for the rest of its step. T02,
T35, T48 and T49 depend on nothing and start with step 1.

**Longest chain:** T58, T26, T55, T56, T40. Five tickets in a row, whatever the number of agents.

**First whole journeys:** T55 (a second phone shows what the first one has) and T57 (the website shows it too). Nobody waits
for the last ticket to try the feature on preprod.

**No public build before T55.** Until then some screens can still save an edit without the queue, and an app that syncs and
forgets edits must never exist outside the team ([D03](decisions/D03-device-memory.md)). One list names those write paths, and
from T26 on CI refuses a production build or update while it is not empty.

## Parallel work

About ten agents are useful at once. With more, the computer and the longest chain decide.

**One owner for each shared place,** or an order when several tickets need it:

| Shared file or place | Who changes it |
| --- | --- |
| Phone database schema and migrations | T52 only |
| The write function of the phone | T52 creates it, T26 changes its inside, the others only call it |
| `client-core/` | T50 the types and stand-ins, T19 the engine, T42 the comparison, T16 the configuration, T13 the event rules, T14 the task rules, T35 the date of the published texts. One folder each |
| Server tables, OpenAPI document and generated clients | T51 only. T49 adds a second sync route: the second to merge generates the clients again |
| Server `sync/` | T20 the route and five kinds, T21 its own file for calendars |
| Account screen on the phone | T25 begins with a small pull request that creates the list and its empty parts. T27, T28, T29 and T30 each fill theirs |
| Phone: `personal-events/data/repository.ts` | T09 first, for its tasks. Then T43, for the events |
| Phone: `legacy-migration/` | T09, then T10, then T43. Each adds a step in a file of its own |
| Phone: `calendar-sources/data/user-calendars/` | T43 first, for the write paths. Then T49, T28 and T30 |
| Phone: `calendar/data/sync/` | T05 (#730) first. Then T09, then T49 |
| Web store and menu | T11 first. Then T12, T13, T44 and T45 in folders of their own. T14 after T12, because both change the details view of a class |
| Keycloak image and realms in the platform repository | The setup below, then T39 |
| Translation files | One group of keys per ticket. Merge often |

**A contract changes by a small pull request of its own,** never inside a build ticket. It changes the types, the examples and
[design.md](design.md) together, and it is announced to the other threads. A change of meaning, or of a decision, needs its approval.

**On the computer:** at most twelve agents, one Android emulator at a time, the tests of the files that changed. The complete
tests in three browsers and on the phones run in CI.

The threads run at most 3 agents (engine and server), 4 (phone), 3 (website) and 2 (login, operations, texts) at once.

**Four threads write code, one thread touches the real world.** The four building threads never touch production, the cluster,
the shared login server, a real secret, a console or spending, and they never ask the owner about them. The thread of the
[setup](#setup-before-delivery) does all of it, with the owner:

- **Pull requests in the platform and Keycloak repositories.** The building thread writes the pull request, tests it with
  stand-ins and has it reviewed. It hands over the link, what changes and what to run after the merge. The setup thread checks
  the plan, merges, runs it and sends the result back.
- **Runs on preprod that need a secret or the cluster,** after the merge of T17, T36 and T37.
- **A new secret or setting.** The code reads it by name, works without it with the feature off, and is tested with a fake value.
  The building thread sends the name and the purpose, never a value.
- **T39, and each production deploy.**

A build ticket is finished when its code is merged, or reviewed and handed over. Its receipt lists the runs still open.

**Receipts:** one file per thread in `delivery/`, so that two threads never write the same page. The website keeps
[delivery-receipt.md](delivery-receipt.md).

## Reviews

A build ticket merges when its checks are green and each line of its definition of done has its proof in the pull request.
Then one independent review reads the whole group, preferably with another model than the one that wrote the code:

| Review | Reads | Looks first at | Its findings are fixed in |
| --- | --- | --- | --- |
| R1 | T50, T51, T52, T53, T58 | The format, the tables, the columns of the phone: what every other ticket copies | The contract itself, before its first user merges |
| R2 | T19, T42, T16, T17, T20, T21 | One person reading another's data, lost edits, deletion | T54 |
| R3 | T09, T10, T43, T26, T27 | The students' present data, edits that forget the queue | T55 |
| R4 | T28, T29, T30 | What joining and leaving erase | T56 |
| R5 | T12, T13, T14 | Data already in the browser, accessibility | A pull request of its own |
| R6 | T44, T45, T48 | What stays on a shared computer, two tabs | T57 |
| R7 | T22, T25, T34 | Sign-in on the phone and the website: tokens, session, cross-site requests | T55 for the phone, T57 for the website, T39 for the pages |
| R8 | T02, T35, T36, T37, T40 | Commands that touch real data, restore, published texts | A pull request of its own |

**Read before their own merge,** one by one:

- T51 and T52, because a change of a database cannot be rewritten once it is applied.
- T54, T55, T56, T57 and T39, the joins: they put together what was built apart, and they repair what the reviews found.
- T49, because it changes what happens to calendars that students already have.
- Every pull request in the platform and Keycloak repositories (parts of T34, T36, T37 and T39), because merging applies it. The
  setup thread merges it. When it touches production or the shared login server, the owner agrees first.

The rules:

- A review starts as soon as the last ticket of its group is merged. A joining ticket is merged only when the reviews of what it
  joins are finished and their findings are fixed. T55 needs R2, R3 and the part of R7 about T25.
- A finding that loses data, shows it to another person or opens a security hole is fixed at once, in a pull request of
  its own.
- T11 has a review of its own, already started.
- **Accounts are switched on in preprod by T39 only,** after R2 and R7.
- **Nothing goes to production before the review that covers it is finished.** A production deploy names a commit whose merges
  are all reviewed. The setup thread asks the owner for each one.

**Size.** 44 tickets, of which T34, T36, T37 and T39 also need small pull requests in another repository, plus about eight for
the setup: about 55 pull requests. If the work grows beyond this, the cuts listed in [product.md](product.md) apply, in that
order: the page of tasks in T14 (reduced to tasks without a class), then [Restaurer] in T30 and T44, then signing out the
other devices in T17, T29 and T44.

## Setup before delivery

No secret is ever written here. "Agent" means that a pull request in the platform repository does it, merged and applied with
the owner's agreement. This list has a thread of its own, which also guides the owner in the consoles and delivers T39.

**Delivery does not wait for it.** Every ticket is built and tested against the local login server of T53 and stand-ins for Google,
Apple, mail and storage. Only T39 needs the whole list. The runs on preprod of T17 and T37 follow it too, after their merge.

**Already settled**

- [x] The share of production calendars whose classes have random or missing ids is counted, with one read-only
  query. Above 5%, [D06](decisions/D06-class-identity.md) is reviewed before going on. *Owner, 10 minutes.* Used by T08, T09 and
  T10. Measured on 2026-12-23 on a sample of production calendars: well below the limit, so D06 stands.
- [x] The login address `sso.timecalendar.app` and the sender `noreply@mail.timecalendar.app` are confirmed.
  Apple and Google keep copies of both, and the address is part of every account. *Owner, 2026-12-24.* Used by T39.
- [x] The place for encrypted backups outside DigitalOcean is Cloudflare R2, which already
  holds the platform's Terraform-managed buckets. *Owner, 2026-12-24.* Used by T17 and T37.

What was done, and what is left, is in the [receipt of the setup](delivery/setup.md).

**Shared login server**

- [x] `sso.lyrolab.fr` runs Keycloak 26.8.4 (platform #490, 2026-12-23).
- [x] The shared Keycloak image contains the unmodified Apple extension 1.18 or later and the feature
  `identity-brokering-api:v2`. Follow `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`.
  *Agent, with the owner choosing the moment.* Used by T39.
- [x] `sso.timecalendar.app` answers for the two realms only: DNS and ingress. *Agent.* Used by T39.
- [x] The package `ghcr.io/timecalendar/keycloak-theme` exists, empty, and the workflow of `lyrolab/keycloak`
  can read it. The workflows of the TimeCalendar repository can write it. *Owner, 5 minutes.* Used by T22 to publish, and by T39.

**Mail**

- [x] `mail.timecalendar.app` is verified in Amazon SES, eu-central-1, with DKIM, a bounce domain, SPF and
  DMARC. *Agent, on the model of `<sister-app>-production-ses.tf`.* Used by T17 and T39.
- [x] An SMTP key of the new SES user is stored in the GitHub secrets of the platform repository as
  `TIMECALENDAR_PRODUCTION_SMTP_USERNAME` and `TIMECALENDAR_PRODUCTION_SMTP_PASSWORD`. *Owner, 15 minutes.*
  Used by T39.

**Apple** ([R05](research/R05-auth.md), section 16.1, has each field)

- [x] "Sign in with Apple" is enabled on `fr.samuelprak.timecalendar`, not in the days around a v4 build,
  because Apple may ask to renew the signing profiles. *Owner, 10 minutes.* Used by T39.
- [x] Two Services IDs, `fr.samuelprak.timecalendar.signin` and `fr.samuelprak.timecalendar.signin.preprod`, with
  the return address of each realm. *Owner, 20 minutes.* Used by T39.
- [x] One key for Sign in with Apple, in the vault, and in the GitHub secrets of the platform repository as
  `TIMECALENDAR_APPLE` (team, key id, key on one line). *Owner, 15 minutes. It downloads once.* Used by T17 and T39.
- [x] `mail.timecalendar.app` and the sender are registered for Apple's hidden addresses, and Apple shows them
  as verified. *Owner, 10 minutes, after the SPF record.* Used by T17 and T39.

**Google** ([R05](research/R05-auth.md), section 16.2)

- [x] Two Google Cloud projects, one per environment, created by Terraform. *Agent.* Used by T39.
- [x] In each, the branding, an external audience, the two scopes `openid` and `userinfo.email`, and one web
  client with the return address of the realm. The clients are stored as `TIMECALENDAR_PREPROD_GOOGLE` and
  `TIMECALENDAR_PRODUCTION_GOOGLE` in the GitHub secrets of the platform repository. *Owner, 40 minutes.* Used
  by T39.

**Realms**

- [x] The `app-realm` module accepts offline session lengths, refresh rules, languages, a public phone client, and Apple
  with `store_token`. The client `account-deletion` may read that token, and both interactive clients name it in the audience of
  their access tokens. The optional scope `offline_access` is open to both clients.
  The realms `timecalendarpreprod` and `timecalendarproduction` are applied with the values of
  [D07](decisions/D07-identity.md), the same as those of the local realm of T53. *Agent.* Used by T39.
- [x] **Proven on the preprod realm with real credentials,** using a throwaway script: Google, Apple with a real
  address, Apple with a hidden address that receives our mail, email sign-up opened in the mail app of a real
  iPhone, a refresh after the shortened idle limit, and the withdrawal at Apple. Results in
  [X08](research/X08-real-login-preprod.md). If Apple fails, [product.md](product.md), assumption 6, says what opens. *Agent, with the owner
  signing in, 40 minutes.* Used by T39.

**Secrets of our own, sealed by a workflow without anybody seeing them** (preprod and production)

- [x] In `timecalendar-env-secret`: `KEYCLOAK_ADMIN_CLIENT_SECRET` (client `account-deletion`),
  `ACCOUNT_DELETION_HASH_KEY`, `APPLE_SIGN_IN_KEY`, `DELETION_RECORD_S3_URL` with write access to the deletion
  records only, and `ACCOUNT_SMTP_URL` for the new sender. *Agent, extends `prepare-quest-account-deletion.yml`.* Used by
  T17 and T39.
- [x] In `timecalendar-frontend-secrets`: `OIDC_CLIENT_SECRET`, `WEB_SESSION_KEY` and `REDIS_URL`, with the
  database number of its environment. *Agent.* Used by T39.

**Backups**

- [x] Four private buckets at Cloudflare R2, two per environment: backups with expiry after 30 days, and deletion records
  with expiry after 40 days. A key opens one bucket only. *Agent, 2026-12-24.* Used by T17 and T37.
- [x] Two `age` key pairs, as in `platform/docs/backup-strategy.md`. Public halves in the platform repository. The
  production private key stays with the owner, in two copies, never in GitHub or the cluster. The preprod private key is
  in a protected GitHub environment, so that the restore workflow can run. *Owner, 2026-12-24.* Used by T37.
- [x] For each environment: a database user that can only read, and a key that can only write the backups. For the
  preprod restore workflow: a key that can read the preprod backups, and a database user that can create and remove
  a separate database. *Agent, on the model of `<sister-app>-restore-drill.yml`.* Used by T37.

**Accounts for tests**

- [x] Three students with an email and a password on the preprod realm, stored as `PREPROD_STUDENT_1` to
  `PREPROD_STUDENT_3` in the GitHub secrets of the TimeCalendar repository and on the machine that runs the
  agents. They are never used to test a deletion. *Agent.* Used by T39 and the QA of E03 and E04.
- [x] Agents can use an iPhone simulator on the Mac mini, with a TimeCalendar preview build and a development
  build. *Agent, 2026-12-24.* Used by the QA of T55 and T56, and of E01 and E03. Without it, the iPhone
  journeys wait for the owner's first session on real phones, and each epic says so.

About 3 hours of the owner in total, most of it in the consoles of Apple and Google.

## After delivery

No ticket and no epic check waits for these. The owner opens the feature, step by step.

1. **Real phones, first session (about 1 hour).** The seven checks of [R05](research/R05-auth.md), section 17, on
   an iPhone and an Android phone with a preview build. The same session reads the times of T10 and the two
   waits of a touch of T55 on the Android phone, if T55 could not. The limit for 10 records on this phone is in T55.
   Part 3 of T55 is merged before this session.
2. **Texts.** The owner approves the privacy policy, the store pages and the review notes written by T35, and
   answers the forms of App Store Connect and the Play Console. Then one pull request sets the date in the constant of
   T35.
3. **Google brand verification,** so that Google shows our name. Two to three working days.
4. **Account for the store reviewers,** on production, with sample data. It waits for the two repairs named in step 5,
   like every account in production, also one for a short test by the team.
5. **The 4.0.0 candidate** is built from a commit that contains T56, and checked with the "v4 cutover" section of
   [mobile/RELEASES.md](../../../mobile/RELEASES.md), the update from the live Flutter app included,
   and after one night where the three journeys passed on Android and iPhone, on a `main` that contains T55. The
   candidate also contains two repairs about what an app keeps without knowing it. The first is the sign-out list:
   what the account lacks counts as not in the account, at a joining and after a restore, and is sent after the
   update. The second is the undo of a deletion on the phone, which must not drop it. Both are on `main` since
   2026-12-25 (#955, and #951 with #962), before the release run of 2026-12-29. Both hold every production candidate,
   the first one given to the team included, and no account opens in production before them, on the website either.
   They do not hold the merge of #906.
6. **Opening in stages.** Each stage starts only when the previous one is quiet.

   | Stage | Who | Lasts | Ends when |
   | --- | --- | --- | --- |
   | Team | Owner and friends, TestFlight and Play internal test, production | 2 weeks | No lost record, the release run of the simulator passed on the commit that the volunteers get, the rehearsals of [design.md](design.md) are dated, second session on real phones done (90 minutes). The load was played with each server held to its memory in production, and its result is written in [design.md](design.md): no server stopped, no error, and every answer within 10 seconds |
   | Volunteers | 50 to 200 students, an external TestFlight group, which Apple reviews once, and a closed test track on Play | 2 weeks | No open bug that loses data or blocks imports. The alerts are quiet. Five people tried to find the option without help. The load limits of [design.md](design.md) are met, with each server held to its memory in production. The busiest hour of production was read on a weekday with classes: database, memory of the servers, imports and refreshes. An alert says when syncs are slow |
   | Everyone, phones | 4.0.0 in both stores, staged release, between February and June | 1 to 2 weeks | No alert |
   | Everyone, website | The website's value of the sign-in switch is turned on | | |

   **Release run of the simulator.** A seed gives the same script on any day, so scripts count, not nights. Everything
   plays on one commit, side by side, and each job has its own range of seeds.

   - On the real server: the planted bugs, the scripts written by hand, 250,000 plain random scripts and 10,000 of each
     other mode.
   - On the model: the planted bugs, the scripts written by hand, the fixed seeds, 2,000,000 plain random scripts, 20,000
     of `--edits` and 100,000 of each other mode.

   It passes when every planted bug is found, the written scripts and the fixed seeds are green, and each other alarm
   has a written verdict. A new loss is one that no sentence of [D02](decisions/D02-conflict-rules.md), no line of
   [edge-cases.md](edge-cases.md) and no accepted risk of the [design of repeating
   events](../repeating-events/design.md) covers. If it needs no rare thing, it fails the run: it is repaired, and the
   run is played again. If it needs one rare thing, the same is true, with two exceptions. When it loses no text, it
   can get a line in edge-cases.md, with its reason. When it loses a text, a decision recorded in D02 can accept it,
   only if a more common story already loses the same text in the same way and is accepted, and if at least two
   repairs were tried and each one stops at point 4 of the sorting rule. The result of the run names each such
   acceptance with its seed. The run is not played again for it, because nothing that it plays has changed.

   The run stays valid for a later commit when nothing changed in `client-core/src`, the contract, the sync of the
   server, or what the apps store for the sync. Any other change asks for a new run. The nightly run goes on during
   both stages.

   Result: the run 52472857475 of 2026-12-29 on `53f3bdbf1` passed, with 27 alarms sorted (#1127). One was a new loss
   that needs a restore of the server, seed 1008634157. It is accepted in D02, loss 3. The exception for a lost text
   was written after this result, for it.

   The switches are yes or no for everybody, so the staged release of the stores is what opens to a share. If the server becomes slow: stop the staged release, then turn off new accounts, then pause sync.

   If 4.0.0 has to be public earlier, it can from T55 on, once review R3 is finished: every edit then goes through the queue,
   sign-in stays hidden, and its review notes say so. The first version reviewed with accounts then shows the option, by the
   minimum version of [D11](decisions/D11-restore-pause-versions.md).
7. **Four weeks after 4.0.0 is public:** one query reads how many upgrading phones hold personal data, with the rule of
   [product.md](product.md).
8. **Twice a year,** and after each change of the account tables: the restore workflow of T37. Once a year, the
   owner opens one production copy with the offline key.
9. **At the end of the first full October:** the freeze rule of [product.md](product.md).

## Approval

- Roadmap, with 4 epics and 52 tickets: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all required edits applied, and the optional edits of T11, T16, T19, T20 and T48;
  mandate: "auto until the roadmap is approved"; evidence `roadmap.md` body sha256 `928bf70130de`,
  files of `epics/` in order of path sha256 `9f41d6f567d8`
- Roadmap, with 4 epics and 48 tickets that start after version 4: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `roadmap.md` body sha256
  `2313dddcfa08`, files of `epics/` in order of path sha256 `6109d8889d90`
- Roadmap, amendment (T49 joins E01, which makes 49 tickets): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Roadmap, amendment (T05 goes before version 4 and ships in 4.0.0, phone and website): approved by human (owner),
  2026-12-23; T3 Code thread "Local vs. Cloud Sync": "yes add T05 to 4.0.0". It keeps its place and number here
- Roadmap, amendment (four threads write code only, the setup thread alone touches production, secrets and the shared login
  server, and delivers T39): approved by human (owner), 2026-12-24; T3 Code thread "Local vs. Cloud Sync": "can we do that all
  in the sign in setup? so agents write code only"
- Roadmap, with 4 epics and 44 tickets built in parallel before 4.0.0: approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Roadmap, amendment (what reading the Apple token needs, and the check of the second token): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-ops-1-advisor-D07-audience-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  all edits applied; mandate: "auto until the end"; evidence local commit `6598d4b5` and #743 at `dd0f24df`
- Roadmap, amendment (T55 owns the wait of a touch while many records arrive, and tries again a joining that did not end):
  approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-T27-r1, round 1), 2026-12-24,
  verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence #793 at `2a925596`
- Roadmap, amendment (T55 gets a third part for the wait of a touch when records arrive, its limit changes, and the
  nightly journeys hold the public builds, not the merge of #825): approved by advisor (Claude Opus 5.6, task
  `cloud-sync-phone-1-advisor-T55-r1`, round 1), 2026-12-25, verdict `approve_with_edits` on both questions, all edits
  applied; mandate: "auto until the end"; evidence: #825 at `d150355f`
- Roadmap, amendment (the 4.0.0 candidate and every account in production wait for two repairs, and T54 plays the
  scripts of repeating events): approved by advisor (Claude Opus 5.6 xhigh, tasks repeat-gate-oldApp-r1 and
  repeat-gate-oldApp-r2, rounds 1 and 2), 2026-12-25, verdict `approve_with_edits`, required edits applied; mandate:
  "hey can we go further and auto until the end this project"; evidence #906 at `d7b8e1381`
- Roadmap, amendment (the load limits on a calm machine and one busy hour of production are read before everyone, and the
  order of what to close when the server is slow): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-load-missed-r1, round 2), 2026-12-25, verdict `revise` for the import limit, with
  the replacement text given, applied; mandate: "auto until the end"; evidence #934 at `2967deeff`
- Roadmap, amendment (the load on a calm machine is played before the volunteers start): approved by advisor (Claude
  Opus 5.6 xhigh, task cloud-sync-server-1-advisor-load-missed-r2, round 3), 2026-12-25, verdict `revise` for the texts,
  with the replacement given, applied; mandate: "auto until the end"; evidence #934 at `2967deeff`
- Roadmap, amendment (one release run of the simulator in the place of 14 nights in a row): approved by advisor (Claude Opus
  5.6 xhigh, task cloud-sync-server-1-advisor-stop-sorting-r1, round 1), 2026-12-29, verdict `approve_with_edits`, required edits
  applied; mandate: "auto until the end"; evidence `main` at `dd9bec5ba`, run 52440245001 at `58e8ec535`
- Roadmap, amendment (a loss of text that needs one rare thing can be accepted in D02, and when a run stays valid):
  approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-release-run-loss-r1, round 1),
  2026-12-29, verdict `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence seed
  1008634157, run 52472857475 at `53f3bdbf1`
