---
kind: roadmap
status: approved
---

# Roadmap

Four epics, 49 tickets. The project starts when version 4 is out: what comes before is in
[Before version 4](../v4-launch/README.md). Eight tickets start earlier, at the owner's request: T03, T04, T08 and T11 to
T15, without any change to the phone app until version 4 is out ([Delivery](README.md#delivery)). T05 also starts earlier:
it ships in 4.0.0, and it is the only ticket of this project that changes the phone app before then. The first two epics need no account. The third starts only after a check
of three numbers. The fourth brings the website into the account.

## Sequencing principles

1. **Useful alone comes first.** Everything a student without an account gains (E01, E02) ships before the
   account is built. If the project stops there, nothing is wasted.
2. **What cannot be corrected later is proven earliest.** Installed phones live for years. The rules of sync
   are written and tested by random scripts (T19, T42) before a server or a screen uses them.
3. **Server before phone, phone before website.** The server is switched off until the clients exist. The
   website can be corrected in minutes, so it goes last.
4. **Version 4 comes first.** Nothing here delays it. It carries the three small parts that are hard to add later.
5. **Everything reaches production switched off.** Opening is a decision of the owner, after delivery.

## Epic order and dependencies

| Epic | Need, and why it is separate | Tickets | Starts when |
| --- | --- | --- | --- |
| [E01](epics/E01-reliable-calendar/README.md) | A calendar that does not lose tasks. Worth doing without accounts | T01 to T10, T49 | Version 4 is out, except T03, T04 and T08, which start now within the delivery mandate, and T05, which ships in version 4. T09 and T10 wait until it is stable |
| [E02](epics/E02-web-parity/README.md) | The website does what the phone does, in one browser. Can be postponed without touching the phone | T11 to T15 | After T04, and T03 with T08 for T12 |
| [E03](epics/E03-phones-share-an-account/README.md) | An account that joins phones and tablets. Can be refused after E01 | T16 to T43 | After the check below |
| [E04](epics/E04-browser-joins/README.md) | The website joins the account. Accounts can open on phones without it | T44 to T48 | After E02 and the phone sync of E03 |

**The check before E03.** The three "stop before building the account if" conditions of
[product.md](product.md): personal data on at least one upgrading phone in ten, v4 public for four weeks
without a data loss or import bug, and import or refresh not being the subject of most new messages. If one
fails, the project stops after E02 and says so.

### Order inside each epic

**E01**

- *Before version 4:* T05, delivered with [Before version 4](../v4-launch/README.md).
- *At once, in parallel:* T01 to T04, T06, T07, and T49. T49 is in production before the first account can start.
- *Then:* T08, which gives phone and website one function to find a class again.
- *When v4.0 is public and stable for two weeks:* T09, then T10. They move real student data, and an urgent
  correction of v4.0 would carry them.

**E02:** T11, then T12 and T13 side by side, then T14, then T15.

**E03**

| Step | Tickets | What it proves |
| --- | --- | --- |
| 1 | T16, T18, T19 | Devices agree every day, in a model. An account can exist |
| 2 | T17, T22, T42, T43 | Devices agree after a restore and after joining. An account can be erased |
| 3 | T20, T23, T26, T34, and T24 then T25 | The same scripts pass on the real server. A phone signs in, and remembers what it has not sent |
| 4 | T21, T41 | An account holds shared calendars |
| 5 | T27, T36, T39 | **First whole journey:** a second phone shows what the first one has |
| 6 | T28, T30, T31, T37 | Two full devices join. Trouble is explained. A backup can be restored |
| 7 | T29, T33, T38 | Leaving. Alerts |
| 8 | T32 | Deletion on the phone |
| 9 | T35, T40 | Published texts are true. Two real apps agree every night |

T24 is merged as late as possible: after it, an urgent correction of v4.0 needs a store build, and until T26 is
merged it first needs a revert of T24 and T25. T09, T10 and T43 are published to v4.0 before it. No build made
after T24 goes to a public store track before T26 is merged, because an app that forgets edits must never exist in
that channel ([D03](decisions/D03-device-memory.md)).

**E04:** T44 can start as soon as T34 is merged, next to steps 4 to 9. T48 follows it. T45 needs T27 and T15.
Then T46 and T47.

**Longest chain:** T04, T08, T09, T10, T43, T26, T27, T28, T29, T32, T40. Eleven tickets in a row, whatever the
number of agents.

## Parallel work

Four or five agents can work at once until T27, two or three after. One ticket at a time may change each of
these, because two changes collide:

| Shared file or place | Tickets |
| --- | --- |
| Phone database schema and migrations | T09, T10, T43, T26 |
| `client-core/` | T04, T08, T18, T19, T42 |
| Server migrations, OpenAPI document and generated clients | T01, T49, T16, T17, T18, T20, T21, T41 |
| Settings and account screens on the phone | T25, T27 to T33 |
| Web store and menu | T11 to T15, T44 to T47 |
| Shared Keycloak image and realms in the platform repository | T23, T39 |
| Translation files | Every ticket with a screen: merge often, small conflicts |

**Size.** 49 tickets, of which five (T16, T18, T23, T34, T36) also need a small pull request in another
repository. The setup below adds about eight. That is about 60 pull requests, more than the 45 to 50 estimated in
[product.md](product.md). The check before E03 is the real stop. At
that check, if E01 and E02 took more than 18 pull requests, the cuts apply before E03 starts. If the work grows beyond this, the cuts
listed in [product.md](product.md) apply, in that order: T15 first (reduced to
tasks without a class), then [Restaurer] in T31, then T33.

## Setup before delivery

Once version 4 is out, nothing in E02 except T12, and in E01 only T08, T09 and T10, waits for the rest of this list.
Everything else on it serves E03 and E04. No secret is ever written here. "Agent" means that a pull request in the platform repository does it, merged
and applied before the tickets start.

**Conditions**

- [ ] [Before version 4](../v4-launch/README.md) is finished: v4.0 is in both stores with its three
  original additions and T05.
  *Owner.* Used by every ticket, except T05, which ships in it, and T03, T04, T08 and T11 to T15, whose phone half waits
  for it.
- [x] The share of production calendars whose classes have random or missing ids is counted, with one read-only
  query, the one that also prepares the launch of version 4. Above 5%, [D06](decisions/D06-class-identity.md) is reviewed
  before going on. *Owner, 10 minutes.* Used by T08, T09 and T10. Measured on 2026-12-23 on a sample of production
  calendars: well below the limit, so D06 stands.
- [ ] v4.0 is public in both stores for two weeks, with quiet crash reports. *Owner.* Used by T09 and T10.
- [ ] The check before E03 is done and its three numbers are written in this file. *Owner, one query and a
  count of messages.* Used by every ticket of E03 and E04.

**Decisions that cannot change later**

- [ ] The login address `sso.timecalendar.app` and the sender `noreply@mail.timecalendar.app` are confirmed.
  Apple and Google keep copies of both, and the address is part of every account. *Owner, 5 minutes.* Used by
  T16, T25, T44.
- [ ] The place for encrypted backups outside DigitalOcean is accepted. Default: Cloudflare R2, which already
  holds the platform's Terraform-managed buckets. *Owner, 5 minutes.* Used by T17 and T37.

**Shared login server**

- [x] `sso.lyrolab.fr` runs Keycloak 26.8.4 (platform #490, 2026-12-23).
- [ ] The shared Keycloak image contains the unmodified Apple extension 1.18 or later and the feature
  `identity-brokering-api:v2`. Follow `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`.
  *Agent, with the owner choosing the moment.* Used by T23, T25, T44.
- [ ] `sso.timecalendar.app` answers for the two realms only: DNS and ingress. *Agent.* Used by T25, T34, T44.
- [ ] The package `ghcr.io/timecalendar/keycloak-theme` exists, empty, and the workflow of `lyrolab/keycloak`
  can read it. The workflows of the TimeCalendar repository can write it. *Owner, 5 minutes.* Used by T22 and T23.

**Mail**

- [ ] `mail.timecalendar.app` is verified in Amazon SES, eu-central-1, with DKIM, a bounce domain, SPF and
  DMARC. *Agent, on the model of `<sister-app>-production-ses.tf`.* Used by T39 and T41.
- [ ] An SMTP key of the new SES user is stored in the GitHub secrets of the platform repository as
  `TIMECALENDAR_PRODUCTION_SMTP_USERNAME` and `TIMECALENDAR_PRODUCTION_SMTP_PASSWORD`. *Owner, 15 minutes.*
  Used by T39.

**Apple** ([R05](research/R05-auth.md), section 16.1, has each field)

- [ ] "Sign in with Apple" is enabled on `fr.samuelprak.timecalendar`, not in the days around a v4 build,
  because Apple may ask to renew the signing profiles. *Owner, 10 minutes.* Used by T17, T25, T32.
- [ ] Two Services IDs, `fr.samuelprak.timecalendar.signin` and `fr.samuelprak.timecalendar.signin.preprod`, with
  the return address of each realm. *Owner, 20 minutes.* Used by T25, T39, T44.
- [ ] One key for Sign in with Apple, in the vault, and in the GitHub secrets of the platform repository as
  `TIMECALENDAR_APPLE` (team, key id, key on one line). *Owner, 15 minutes. It downloads once.* Used by T17, T25,
  T39.
- [ ] `mail.timecalendar.app` and the sender are registered for Apple's hidden addresses, and Apple shows them
  as verified. *Owner, 10 minutes, after the SPF record.* Used by T39 and T41.

**Google** ([R05](research/R05-auth.md), section 16.2)

- [ ] Two Google Cloud projects, one per environment, created by Terraform. *Agent.* Used by T25, T39, T44.
- [ ] In each, the branding, an external audience, the two scopes `openid` and `userinfo.email`, and one web
  client with the return address of the realm. The clients are stored as `TIMECALENDAR_PREPROD_GOOGLE` and
  `TIMECALENDAR_PRODUCTION_GOOGLE` in the GitHub secrets of the platform repository. *Owner, 40 minutes.* Used
  by T25, T39, T44.

**Realms**

- [ ] The `app-realm` module accepts offline session lengths, refresh rules, languages, a public phone client, and Apple
  with `store_token` and the role `read-token`. The optional scope `offline_access` is open to both clients.
  The realms `timecalendarpreprod` and `timecalendarproduction` are applied with the values of
  [D07](decisions/D07-identity.md). *Agent.* Used by T16, T17, T23, T25, T34, T39, T44.
- [ ] **Proven on the preprod realm with real credentials,** using a throwaway script: Google, Apple with a real
  address, Apple with a hidden address that receives our mail, email sign-up opened in the mail app of a real
  iPhone, a refresh after the shortened idle limit, and the withdrawal at Apple. Results in a dated note under
  `research/`. If Apple fails, [product.md](product.md), assumption 6, says what opens. *Agent, with the owner
  signing in, 40 minutes.* Used by T17, T25, T32, T44.

**Secrets of our own, sealed by a workflow without anybody seeing them** (preprod and production)

- [ ] In `timecalendar-env-secret`: `KEYCLOAK_ADMIN_CLIENT_SECRET` (client `account-deletion`),
  `ACCOUNT_DELETION_HASH_KEY`, `APPLE_SIGN_IN_KEY`, `DELETION_RECORD_S3_URL` with write access to the deletion
  records only, and `ACCOUNT_SMTP_URL` for the new sender. *Agent, extends `prepare-quest-account-deletion.yml`.* Used by
  T17, T32, T33 and T41.
- [ ] In a new `timecalendar-web-env-secret`: `OIDC_CLIENT_SECRET`, `WEB_SESSION_KEY` and `REDIS_URL`, with the
  database number of its environment. *Agent.* Used by T34, T44, T47.

**Database and backups**

- [ ] The TimeCalendar database runs on the latest Postgres version. The owner plans this migration as a project of its
  own. The version is written here once it is done. *Owner.* Used by T37.
- [ ] Two private buckets at the accepted provider, one per environment, with expiry after 30 days for backups and
  40 days for deletion records. *Agent.* Used by T17 and T37.
- [ ] Two `age` key pairs, as in `platform/docs/backup-strategy.md`. Public halves in the platform repository. The
  production private key stays offline, on the owner's laptop and on paper. The preprod private key goes to a
  protected GitHub environment, so that the restore workflow can run. *Owner, 10 minutes.* Used by T37.
- [ ] For each environment: a database user that can only read, and a key that can only write the backups. For the
  preprod restore workflow: a key that can read the preprod backups, and a database user that can create and remove
  a separate database. *Agent, on the model of `<sister-app>-restore-drill.yml`.* Used by T37.

**Accounts for tests**

- [ ] Three students with an email and a password on the preprod realm, stored as `PREPROD_STUDENT_1` to
  `PREPROD_STUDENT_3` in the GitHub secrets of the TimeCalendar repository and on the machine that runs the
  agents. They are never used to test a deletion. *Agent.* Used by T34, T39, and the QA of E03 and E04.
- [ ] Agents can use an iPhone simulator on the Mac mini, with a TimeCalendar preview build and a development
  build. *Owner, 15 minutes.* Used by the QA of T09, T10, T25, T26, T27 to T33, T43, E01 and E03. Without it, the iPhone
  journeys wait for the owner's first session on real phones, and each epic says so.

About 3 hours of the owner in total, most of it in the consoles of Apple and Google.

## After delivery

No ticket and no epic check waits for these. The owner opens the feature, step by step.

1. **Real phones, first session (about 1 hour).** The seven checks of [R05](research/R05-auth.md), section 17, on
   an iPhone and an Android phone with a preview build.
2. **Texts.** The owner approves the privacy policy, the store pages and the review notes written by T35, and
   answers the forms of App Store Connect and the Play Console. Then one pull request sets the date in the constant of
   T35.
3. **Google brand verification,** so that Google shows our name. Two to three working days.
4. **Account for the store reviewers,** on production, with sample data.
5. **Check again** that at least one upgrading phone in ten holds personal data, if the account was built before
   that number was known.
6. **Opening in stages.** Each stage starts only when the previous one is quiet.

   | Stage | Who | Lasts | Ends when |
   | --- | --- | --- | --- |
   | Team | Owner and friends, TestFlight and Play internal test, production | 2 weeks | No lost record, second session on real phones done (90 minutes) |
   | Volunteers | 50 to 200 students who asked for sync | 2 weeks | The six alerts are quiet. Five people tried to find the option without help |
   | Everyone, phones | Staged release in both stores, between February and June | 1 to 2 weeks | No alert |
   | Everyone, website | The website's value of the sign-in switch is turned on | | |

7. **Twice a year,** and after each change of the account tables: the restore workflow of T37. Once a year, the
   owner opens one production copy with the offline key.
8. **At the end of the first full October:** the freeze rule of [product.md](product.md).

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
