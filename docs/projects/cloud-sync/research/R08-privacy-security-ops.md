# R08: Privacy, security and operating it

Researcher R08, round 1. Everything here was checked on 2026-12-23 unless a line says otherwise.
Code citations are `path:line` in the TimeCalendar repo at `02f4ed27` (origin/main). Paths that start with `platform/`, `quest/`, `tasks/` or `<sister-app>/` are in other repositories.
This is engineering research, not legal advice.

Gate labels used throughout:

- **BETA**: required before any real student's personal data reaches the server.
- **GA**: required before general release.
- **LATER**: worth doing, with a stated trigger.
- **NO**: not worth it for this product.

## Summary

1. Sync is lawful and low-drama if it is an opt-in service (contract basis), email-only, deletable in one step, and the privacy policy and store answers change in the same release. Ten statements in today's policy and store files become false the day sync ships.
2. The most serious data-loss trap is already in the code: removing a calendar on one phone hard-deletes it on the server for everyone who holds its token. With sync, that becomes "I removed it on my old phone and it vanished everywhere".
3. The most serious security bug class is one user reading or overwriting another's rows. The fix is structural: every synced table is keyed on `(account_id, id)`, and every endpoint has a two-user test.
4. Calendar import has no protection against fetching internal addresses (SSRF). This is a risk today, before sync. Fix it before the beta.
5. The database is recorded as PostgreSQL 14 on a single shared node. PostgreSQL 14 reached end of life on 2026-11-12, and DigitalOcean says it upgrades remaining clusters outside the maintenance window. Check its real version now.
6. Backups exist (7 days, point in time, by forking the whole cluster), but there is no TimeCalendar backup document, no offsite copy, no rehearsed restore and no alert rule. That is acceptable for a cache of school timetables. It is not acceptable for the only copy of a web user's notes.
7. After a restore, clients must re-upload what they have. They must not wipe themselves, which is what the common "invalid sync token" recipe tells them to do.
8. Deletions must survive a restore too: keep a small ledger of erased accounts outside the database and replay it.
9. Sync needs an off switch that leaves the app fully working. The app is local-first, so "paused" is a safe state. The flag system exists, but its registry is empty and Flipt is off in production.
10. Production does not yet run the retention and policy work of #706. Promote it before anything here reaches users.

## Recommendations, ranked by confidence

### Very high confidence

**R1. Never let a signed-in device call the public "delete calendar" endpoint as a side effect. (BETA)**
Split two actions that are one today: "remove from my account" (deletes the account's link to the calendar) and "erase this calendar from the server" (the existing hard delete). "Remove from this phone" at sign-out clears local rows only and must not go through the existing `remove` action. Details in [section 4.2](#42-removing-a-calendar-becomes-dangerous).

**R2. Key every synced row on `(account_id, id)`, and test every endpoint with two users. (BETA)**
Client-generated ids plus `ON CONFLICT (id) DO UPDATE` would let user B overwrite user A's row by sending A's id. A composite key makes that impossible. Repositories take `accountId` as a required argument.

**R3. Check the PostgreSQL version of `db-postgresql-fra1` this week and choose the upgrade date yourself. (Now, independent of sync)**

**R4. Update the privacy policy, both store declarations and the in-app text in the same release as sync. (BETA)**
The exact lines are listed in [section 3](#3-what-must-change-in-the-policy-and-the-stores).

**R5. Ship account deletion in the app and on the web from the first beta. (BETA)**
Apple and Google both require it. Reuse the Quest order (lock the row, delete, delete the Keycloak user, commit) and the Tasks marker that stops a still-valid access token from re-creating the account.

**R6. Block private addresses in the calendar fetcher. (BETA, and a present-day risk)**

**R7. Put the refresh token in the device-only keychain, never in SQLite or MMKV. (BETA)**
Both of those are included in iCloud and Android backups on purpose.

**R8. Never log a sync body, and never put personal text in a push payload or a Redis job. (BETA)**
Prove it with a canary test: sync an event with a unique title, then assert that the string appears in no log line, span or queue payload.

### High confidence

**R9. Use contract, not consent, as the legal basis for sync, with an explicit opt-in screen. (BETA)**
This matches today's policy wording for calendar sync ("performing the service you ask for"). The digital consent age of 15 applies to processing based on consent, so it does not become an age gate here.

**R10. After a restore, change a server "epoch", then have clients pull everything and re-push what they hold. Never wipe. (Protocol field: BETA. Runbook: GA)**
The field has to be in the first protocol version, because old app versions cannot be taught later.

**R11. Add kill switches before the first beta user. (BETA)**
A global sync switch, a read-only mode, and a separate switch for new sign-ups. The anonymous routes never depend on them.

**R12. Rate-limit sync by account, never by IP. (BETA)**
A campus shares one public address. Put quotas on rows, field sizes and body size so the account cannot become free storage.

**R13. Keep deleted accounts deleted after a restore with an external erasure ledger. (GA)**

**R14. Collect an email address and nothing else. (BETA)**
No first name, last name, birth date or school in Keycloak. Keycloak's default profile asks for names, so the realm must override it.

**R15. Require a verified email before sync starts, and keep Keycloak's default linking flow. (BETA)**

### Medium confidence

**R16. Set the mobile session idle limit to about 180 days, not the 30 days the sister app uses. (BETA)**
The app never nags people to sign in, so an expired session is silent. A university summer break can last three to four months; with 30 days, most students would return in September signed out without noticing.

**R17. Launch with email and password only, or with Google and Apple together, but not with Google alone on iOS. (BETA)**
Google sign-in on iOS triggers App Store guideline 4.8, and Apple sign-in needs a community extension in the Keycloak image that every Lyro Lab app shares.

**R18. Stay on the shared database cluster for the beta. Decide on a dedicated one before general release using the restore drill. (GA decision)**
A dedicated cluster costs about $30 a month and isolates TimeCalendar, but the owner asked for no paid subscriptions. The shared cluster gives the same recovery point, only a slower recovery.

**R19. Write a short DPIA before general release. (GA)**
It is arguably required, takes half a day at this size, and most of it is already in this file.

### Low confidence

**R20. Skip Postgres row-level security, field-level encryption, DPoP and a separate audit database. (NO)**
Each one adds real operating cost for a threat that R2, R7 and R8 already cover at this scale.

## Work list by gate

| Before the beta | Before general release | Later, with a trigger | Not worth it |
|---|---|---|---|
| Promote #706 to production | Restore drill on a real fork, with the time measured | Purge accounts inactive for 24 months (first one is possible 24 months after launch) | End-to-end encryption (owner decision) |
| Confirm the Postgres version | `BACKUP.md` for TimeCalendar and for Keycloak | Standby node, if the drill or an outage shows the need | Row-level security |
| Private-address blocking in the fetcher | Daily encrypted offsite dump | Purge of never-verified accounts, if they pile up | Encrypting notes column by column |
| Composite keys and two-user tests | Erasure ledger and its replay script | Session list in the app, if support asks for it | Age verification |
| Split "remove" from "erase" | Restore runbook, rehearsed with a real phone | Passkeys or second factor | DPoP, certificate pinning |
| Account deletion, in app and on web | All alerts and the dashboard | Separate Redis for preprod and production | Hashing calendar tokens |
| "Delete cloud data" without deleting the account | Content Security Policy on the web app | | Antivirus or content scanning |
| Data export as JSON (a simple endpoint) | DPIA | | A support admin screen that shows notes |
| Kill switches, quotas, account rate limits | Network policy on the backend | | A data protection officer |
| Epoch and server cursor in the protocol | Lawyer's read of the policy and terms (see open questions) | | |
| Policy, store files, review notes, demo account | | | |
| Record of processing and a one-page breach runbook | | | |
| Three alerts: sync errors, sign-in probe, deletion failures | | | |
| One logical dump and restore rehearsal | | | |

---

# Evidence

## 1. What the app promises today

### 1.1 The published policy is older than the code

OBSERVED:

- The repo's policy says "Last updated: December 11, 2026" and describes the one-year deletion of inactive calendars (`web/src/locales/en/privacyPolicy.json`, changed by #706, commit `acaaaf08`).
- Production runs `main-c7e9d910` (`platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-production/values.yaml:12`). `git merge-base` shows that #706 is **not** an ancestor of that commit.
- The live page https://timecalendar.app/privacy-policy, fetched on 2026-12-23, is dated 10 December 2026, still lists Firebase **Analytics**, and says identifiers are kept while in use, with no one-year rule.

So a user reading the policy today does not see the rules the repo describes, and the nightly retention job is not running in production. This is harmless now, but sync must not be built on the assumption that retention is live.

### 1.2 Statements that sync makes false

| Where | Today's statement | Why it breaks |
|---|---|---|
| `privacyPolicy.json:12` | "No account: the app never asks for your name or a password." | An optional account exists |
| `privacyPolicy.json:14` | "Your personal events, checklists, hidden events and preferences stay on your device." | Synced for people who opt in |
| `privacyPolicy.json:22` | Saved "only in the app's local storage. It is not sent to our servers and is deleted when you uninstall the app" | Three false claims for a signed-in user |
| `privacyPolicy.json:40` | The notification token "is not linked to any identity" | It may be linked to an account |
| `privacyPolicy.json:61` | "None of this data is linked to your identity" | Calendars become linked to an account |
| `privacyPolicy.json:103` | "Because the app has no account, we cannot identify you without your help" | We can identify an account holder |
| `privacyPolicy.json`, cookies | "The app uses no cookies" | Keycloak sets cookies on its sign-in host; a web session may too |
| `mobile/store/data-safety.md` | Account creation "None"; user IDs and personal events "Not collected" | Both change |
| `mobile/store/app-privacy.md` | "There is no account"; nothing linked to identity | Several types become linked |
| `mobile/store/review-notes.md:3,7` | No sign-in, no demo account | Reviewers need a demo account |

### 1.3 Gaps that already exist

OBSERVED, and worth fixing in the same policy pass:

- **Cloudflare** is listed only for app updates (R2). It also terminates TLS for `timecalendar.app` and `sso.lyrolab.fr` (response header `server: cloudflare`; `platform/docs/cloudflare-edge.md:127`), so it can technically see request content.
- **The feedback board** is not listed. It receives the contact form message, the email address, the calendar link and the calendar ids (`server/src/modules/contact/services/contact.service.ts:26-38`; set in the production values, line 78). If the board and TimeCalendar have the same legal owner it is not a third party, but the policy should still say where messages go.
- **AWS SES** (`eu-central-1`) would send Keycloak's verification and password emails (`platform/terraform/envs/keycloak-lyrolab/smtp.tf`). It becomes a processor the day accounts exist.

### 1.4 What deletion and retention do now

OBSERVED in `server/src/config/constants.ts:61-88`: a job at 03:00 deletes, in batches of 500, inactive calendars after 365 days, change logs after 365, failures after 90, migration reports after 180, stale notification subscriptions after 90, and revoked push tokens after 1.
The inactivity test is `COALESCE("lastAccessedAt","updatedAt","createdAt") < cutoff` (`server/src/modules/data-retention/repositories/data-retention.repository.ts:22-26`).

This is a ready-made pattern for inactive accounts. It also needs one change for sync: **a calendar referenced by a living account must not be purged**, or a student who works on the web in a quiet year loses their school calendar.

`POST /v1/calendars/delete` hard-deletes a calendar and all its content for every holder of the token (`server/src/modules/calendar/controllers/calendar-v1.controller.ts:67-84`, #712). The controller states the model plainly: "Possession of the calendar token is the only authorization: there is no owner" (`:48`).

## 2. What changes when we store personal content

### 2.1 Legal basis

**Recommendation: contract, GDPR article 6(1)(b).** The student asks for their data on several devices, and storing it is the service itself.

- It is consistent with the policy's existing basis for calendar sync (`privacyPolicy.json:85`).
- Consent would be the wrong tool. Withdrawing it means "stop syncing and delete", which is already the off switch, and it would bring the parental rules in 2.2.
- Contract gives the user the right to portability (article 20), so an export is owed. See 2.6.
- The opt-in screen is still essential. It is how the person knowingly asks for the service. It should say in one or two sentences that notes, personal events and checklists will be stored on our servers in the EU, readable by the service (no end-to-end encryption), and removable at any time.

Keep crash reports and security logs on legitimate interest, as today.

### 2.2 Minors

OBSERVED: the Play listing targets 13 to 15, 16 to 17 and 18+ (`mobile/store/ratings-and-compliance.md:43`), and the policy says the app is "for pupils and students" and does not knowingly collect identifiable data from under-15s (`privacyPolicy.json:120`). Those two are already in tension. Accounts make the tension real, because an email address is identifiable data.

What the rules say:

- In France the digital consent age is 15, and under 15 the child and one parent consent together. The CNIL ties this to processing **based on consent** ([CNIL recommendation 4](https://www.cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans); [GDPR art. 8](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2)). Article 8(3) leaves contract law untouched.
- For account creation, the CNIL's view is that minors of 15 and over can act alone if the service suits them, protects their data strictly, informs them clearly, and lets parents ask for deletion. It says this is subject to what courts decide, and the page is marked as being updated ([recommendation 1](https://www.cnil.fr/fr/recommandation-1-encadrer-la-capacite-dagir-des-mineurs-en-ligne)).
- On age checks, the CNIL wants a method proportionate to the risk. It cites the UK regulator's position that a plain declaration can be enough for a low-risk service ([recommendation 7](https://www.cnil.fr/fr/recommandation-7-verifier-lage-de-lenfant-et-laccord-des-parents-dans-le-respect-de-sa-vie-privee)).
- The 2026 law on under-15s and social networks does not reach us. Its ban was struck down ([Conseil constitutionnel, 2026-911 DC, 14 August 2026](https://www.conseil-constitutionnel.fr/actualites/communique/decision-n-2026-911-dc-du-14-aout-2026-communique-de-presse)), and it targeted social networks. Sharing is out of scope here.

**Cheapest adequate control (BETA):**

- Terms line on the sign-up page: "You are 15 or older, or a parent agrees to you creating this account."
- No birth date, no age gate, no verification. Collecting a birth date would add data in order to protect data.
- Plain-language information a 15-year-old can read. Parents can write to `hello@timecalendar.app` to ask for deletion.
- The app without an account remains the full product for younger pupils, which is a strong proportionality argument.
- Re-check Apple's and Google's age questionnaires. The current answer is that the app "does not ask for an age" (`ratings-and-compliance.md:26`), and that stays true.

### 2.3 Sensitive content in free text

A checklist can say "take my medication", and an event can be "psychologist, 14:00" or a prayer time. Health and religious data are special categories (GDPR article 9). We do not ask for them, but we will hold some.

The CNIL's advice for free-text fields is to limit them and remind users not to enter sensitive data ([CNIL](https://www.cnil.fr/fr/verifier-la-pertinence-des-donnees)).

- One sentence on the opt-in screen: "Avoid putting health or other sensitive details in synced notes." **(BETA)**
- No analysis, indexing, classification or model training on this text, and say so in the policy. **(BETA)**
- No admin screen that shows it (see 4.9). **(BETA)**
- A hint under every note field: **NO**. It clutters the app and trains people to ignore it.

### 2.4 Retention

| Data | Proposed rule | Gate |
|---|---|---|
| Account and synced content | Until the person deletes it, or 24 months after the last sync or sign-in | Say it in the policy at BETA. The job is LATER: no account can reach 24 months before then. Store `last_seen_at` from day one |
| Tombstones (deleted rows) | Drop the content at once and keep only id, version and date for 180 days, then purge | BETA |
| Erased-account marker | One hour, HMAC only (Tasks pattern) | BETA |
| Erasure ledger | 40 days, HMAC and date only | GA |
| Sync request logs | 15 days, as VictoriaLogs already does, with no body | BETA |
| Offsite dumps | 30 days, encrypted | GA |
| Calendar referenced by an account | Exempt from the 365-day purge | BETA |

The CNIL recommends two years after the person's last activity for customer accounts, and says the person may be warned first ([CNIL](https://www.cnil.fr/fr/questions-reponses-sur-les-referentiels-relatifs-la-gestion-des-activites-commerciales-et-des)). The server already has a mailer (`server/src/modules/mailer/services/mailer.service.ts`), so one warning email 30 days before is cheap when the job is written.

The tombstone period should match the longest supported offline gap, so that a phone returning in September does not resurrect what was deleted in May. That is why it is 180 days, the same as the session idle limit in R16.

### 2.5 Deletion

Three separate actions, because students will mean different things by "delete":

1. **Stop syncing on this phone** (sign out). Asks whether to keep or remove local data, as the owner decided.
2. **Delete my cloud data**, keep the account. Useful for someone who tried sync and changed their mind.
3. **Delete my account.** Removes the cloud data and the Keycloak user.

Store requirements (BETA, both blocking for review):

- **Apple 5.1.1(v)**: deletion of the whole account can be started inside the app, without a support email. If it takes time, say so ([Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)).
- **Google Play**: an in-app path **and** a web link that works without the app, entered in the Data safety form ([Google](https://support.google.com/googleplay/android-developer/answer/13327111)).

Server order, copied from Quest (`quest/packages/backend/README.md:22-25`, `quest/packages/backend/src/accounts/me.controller.ts:66-79`): lock the account row, delete in an open transaction, delete the Keycloak user, commit. If Keycloak fails, roll back and return 503, so a retry is safe.

**The re-creation problem.** Access tokens live 5 minutes (`platform/terraform/modules/providers/keycloak/app-realm/main.tf:24`) and are checked without calling Keycloak. If phone A deletes the account while tablet B holds a valid token, B's next sync can create a new empty account and upload everything again. Quest accepts this (`README.md:13-14`). TimeCalendar should not, because its clients upload by themselves. Use the Tasks approach: keep an HMAC of issuer and subject for one hour and refuse sign-ups that match (`tasks/packages/backend/src/modules/users/erased-subjects.ts:7-48`).

**What the other devices do.** They receive a distinct "account deleted" answer, stop syncing, drop their token and keep their local data. Wiping them would surprise people and contradict the local-first promise. The confirmation screen should say so: "Your phones keep their own copy."

**What happens to the school calendars.** The account's links go. The calendar itself stays under its token, because a phone may still use it, and the inactivity job removes it later. The policy should state this.

### 2.6 Access and portability

`GET /v1/me/export` returns one JSON file with the profile, calendar names, personal events, checklists, hidden events and overrides. JSON is one of the formats the CNIL names ([CNIL](https://www.cnil.fr/fr/preparer-lexercice-des-droits-des-personnes)). Tasks approved a similar streamed export with no stored copy (`tasks/docs/projects/accounts/decisions/D05-retention.md`).

- An endpoint and a button on the web account page: **BETA**. It is about a day of work for a person and avoids handling requests by hand within the one-month limit.
- This is not the "send a backup file to myself" feature the owner rejected. Do not add an import, and do not promote it in the app.

### 2.7 Processors and location

| Processor | Sees | Location | Action |
|---|---|---|---|
| DigitalOcean | Database, backups, pods | Frankfurt | Already listed. Its [DPA](https://www.digitalocean.com/legal/data-processing-agreement) relies on the Data Privacy Framework, then standard clauses |
| Cloudflare | All HTTPS traffic at the edge | Global | Extend the current entry |
| AWS SES | Email address, verification mails | Frankfurt | Add |
| Google sign-in | That the person signs in to TimeCalendar | US and EU | Add if Google is offered |
| Apple sign-in | Same | US and EU | Add if Apple is offered |
| Firebase | Push tokens, crash reports | US and EU | Already listed. Set no user id |

DigitalOcean's DPA promises breach notice "without undue delay" with no number of hours. Our own 72-hour clock starts when we become aware.

### 2.8 Breach duties, register and DPIA

- **Breach.** Notify the CNIL within 72 hours if there is a risk to people, tell the people if the risk is high, and record every breach internally. A first incomplete notice is allowed ([CNIL](https://www.cnil.fr/fr/notifier-une-violation-de-donnees-personnelles)). Control: a one-page runbook with who decides, the CNIL form link, how to list affected accounts and how to email them. **BETA.**
- **Register (article 30).** One new entry for "account and sync". **BETA**, half an hour.
- **DPIA.** Mandatory when two of nine criteria are met ([CNIL](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd)). Vulnerable people (minors) is clearly one. Large scale could be a second, and the CNIL gives no number. INFERENCE: borderline, so writing a short one costs less than arguing about it. **GA.**
- **Data protection officer.** INFERENCE: not required at this size and purpose. **NO.**

## 3. What must change in the policy and the stores

`mobile/store/README.md` already requires the policy, the Apple label and the Play form to change in one PR, and `store.test.ts` fails when the label and `IOS_PRIVACY_MANIFESTS` (`mobile/app.config.ts:86-87`) disagree. Keep using that guard.

**Privacy policy (French and English)**

- Split "Without an account" (unchanged promises) from "If you turn on sync". This keeps the current promise true for most users, and it is the honest way to present an optional account.
- New rows for data, legal basis, retention, processors (Cloudflare edge, SES, the feedback board, the identity providers offered) and cookies.
- Deletion: how, how fast, what stays on phones, and that encrypted backups expire within 30 days.

**Google Play Data safety** ([types](https://support.google.com/googleplay/android-developer/answer/10787469), [deletion](https://support.google.com/googleplay/android-developer/answer/13327111))

- Account creation: from "None" to the methods offered, plus the account deletion URL.
- Add **User IDs**, and an "Account management" purpose for **Email address**.
- Add **Calendar events**. Google defines it as "Information from a user's calendar such as events, event notes, and attendees".
- Add **Other user-generated content** for checklists.
- All marked optional. Optional collection must still be declared.
- Remove personal events, checklists and hidden events from "Not collected", and correct the sentence that says uninstalling removes everything.

**Apple privacy label** ([definitions](https://developer.apple.com/app-store/app-privacy-details/))

- **Email Address**, **User ID** and **Other User Content**: collected, **linked** to identity, not used for tracking, purpose App Functionality.
- **Device ID**: becomes linked if the push token is stored against an account. INFERENCE: keep push subscriptions keyed on the installation and it can stay unlinked. That is one good reason not to attach tokens to accounts in version 1.
- **Crash Data** stays unlinked only while nobody calls `setUserId`. No code calls it today. Add a test or a lint rule.

**Review and ratings files**

- `review-notes.md`: say that sign-in is optional and where to find it, and provide a permanent demo account with a verified email and sample data.
- `ratings-and-compliance.md:19`: "user-generated content: No" stays defensible, because content is private to its author and sharing is out of scope. `:68`: account deletion now applies.

**Guideline 4.8.** Offering Google sign-in on iOS requires an equivalent option that limits data to name and email, lets the user hide the email, and does not track ([Apple](https://developer.apple.com/app-store/review/guidelines/)). Apple does not name Sign in with Apple in the rule, but it is the obvious fit. Email and password alone does not trigger it.

## 4. Threat model

### 4.1 Risk table

Likelihood and impact are my judgement (INFERENCE) for a free student app with one operator.

| # | Risk | Likelihood | Impact | Cheapest adequate control | Gate |
|---|---|---|---|---|---|
| T1 | User B reads or overwrites user A's rows | Medium | High | Composite key, required `accountId`, two-user test per endpoint | BETA |
| T2 | Removing a calendar on one device erases it everywhere | High | High | Separate unlink from erase | BETA |
| T3 | Import URL reaches internal services (SSRF) | Medium | High | Block private ranges at connection time and on each redirect | BETA |
| T4 | Same, if the code check is bypassed | Low | High | Egress network policy | GA |
| T5 | Account takeover through an unverified email | Low with defaults, high if misconfigured | High | `verify_email = true`, default linking flow, account keyed on subject | BETA |
| T6 | Refresh token leaks through a phone backup | High if stored in MMKV or SQLite | High | Secure store, device-only class | BETA |
| T7 | Stolen refresh token used elsewhere | Low | Medium | Rotation on, "sign out everywhere", idle limit | BETA |
| T8 | Notes appear in logs, traces, crash reports or queue jobs | Medium | High | No bodies anywhere, plus the canary test | BETA |
| T9 | Notes appear in a push payload | Low | High | Payload carries at most "something changed" | BETA |
| T10 | Database leak exposes calendar tokens and feed URLs | Low | High | Reference by foreign key, no copies, never return the URL | BETA |
| T11 | School feed URL with embedded credentials spreads | Medium | Medium | Stop sending it to the feedback board by default, shorten failure rows | GA |
| T12 | Account used as free storage | Low | Low | Row, field and body limits | BETA |
| T13 | Mass sign-up or password guessing | Medium | Medium | Existing lockout, verified email, sign-up switch | BETA |
| T14 | Script injection on the web steals the session | Low | High | Content Security Policy, session-only token storage | GA |
| T15 | An operator browses notes | Low | High | No admin screen, database access by exception | BETA |
| T16 | Deleted account comes back | Medium | High | One-hour marker, erasure ledger | BETA, GA |
| T17 | Import endpoint used for flooding or huge files | Medium | Medium | Size and redirect caps, generous per-IP limit | BETA |
| T18 | Preprod touches production data | Low | High | Separate realm and database. The shared Redis is split by index only | BETA |
| T19 | Keycloak admin credential in our backend leaks | Low | High | Scope is one realm only. Rotate it, never log it | BETA |

### 4.2 Removing a calendar becomes dangerous

OBSERVED. The mobile action `remove(id)` always records a server-side delete and then drains the queue (`mobile/src/features/calendar-sources/data/user-calendars/actions.ts:34-52`). The drain skips the delete only if the token is still held **on that phone** (`pending-deletes.ts:109-128`). The server then hard-deletes the calendar, its events and its logs for every holder.

Today this is right for one person with one phone, and it honours "deleting a calendar in the app deletes it from our servers". With sync it fails in three ordinary situations:

1. A student removes a calendar on an old phone before selling it. The new phone loses it too.
2. A student signs out and picks "remove from this phone". If that reuses `remove`, all their calendars are erased on the server.
3. An offline phone with a queued delete comes back a week later and erases a calendar that is in use elsewhere.

Cheapest control:

- Signed in: `remove` deletes the account's link and syncs as a tombstone. It never calls `/v1/calendars/delete`.
- The server erases the calendar row when the last account link goes **and** nobody has accessed it for the retention period. That is the existing job plus one condition.
- When someone signs in, pending deletes recorded while signed out are still sent, except for a token the account now references.
- The server refuses the anonymous delete when an account references the calendar, unless the caller is that account. Answer 204 anyway, so old app versions do not retry forever. The policy sentence "deleting a calendar in the app deletes it from our servers" then needs "unless an account still uses it".

The last point matters most. **Old app versions will keep calling the anonymous endpoint for years**, so the server has to protect accounts, not only the new client.

### 4.3 Broken object-level authorisation

OWASP ranks this first among API risks and recommends a check on every record access, random ids, and tests that block a deploy ([API1:2023](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization)).

Specific to this design:

- Mobile ids are generated on the phone (`personal_events.uid`, `checklist_items` uuid, `mobile/src/db/schema.ts:65,213`). A phone cloned from a backup sends the same ids from a different account. With a global primary key that is either a conflict error or an overwrite. With `(account_id, id)` it simply works.
- `token` in a request body must not grant account access. The account side only accepts calendar ids that are already linked, or a token that it resolves and then links.
- `@lyrolab/nest-shared` 2.13.1 checks issuer and RS256, but its `audience` option is **optional** (`dist/auth/strategies/jwt.strategy.js`). Set it, or a token issued for another client in the realm is accepted.
- Test shape: for each sync endpoint, user B sends user A's ids for read, update and delete. Assert that A's rows are unchanged and that B's answer does not reveal they exist.

Row-level security in Postgres: **NO** for now. With connection pooling it needs a session variable set in every transaction, and a mistake fails as "no rows", which is hard to notice in a sync engine.

### 4.4 Tokens on the device and on the web

**Mobile**

- `SQLite/` and `mmkv/` are backed up on Android (`mobile/plugins/with-android-backup.js:24-27`) and on iCloud (`mobile/app.config.ts:205-216`), and MMKV is not encrypted. That is right for calendars and wrong for a session.
- `expo-secure-store` is not a dependency yet; `expo-web-browser` is (`mobile/package.json:43`). Reuse the sister app's approved choices: system browser with PKCE, refresh token in secure storage, access token in memory only, one refresh at a time (`<sister-app>/docs/projects/mobile-app/decisions/D22-mobile-sign-in.md`, `<sister-app>/packages/mobile/src/lib/storage/secureStore.ts:5`, which uses `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`).
- The app has a custom Android backup config, so set `configureAndroidBackup: false` in the secure-store plugin and check that its preferences file stays excluded. The current config is an allowlist, so this should hold ([Expo docs](https://github.com/expo/expo/blob/main/docs/pages/versions/v59.0.0/sdk/securestore.mdx)).
- **On iOS, keychain values survive an uninstall** (same page). A student who uninstalls, then reinstalls, would be silently signed in. The Play text says uninstalling "removes everything stored on the device". Clear any leftover token at first launch when the local database is new. **BETA.**
- A phone restored from a backup has the data, the cursor and the pending changes, but no session. Treat it as signed out: keep the data, show nothing. If the person signs in again to the **same** account, sync resumes. If it is a **different** account, treat it as a first sign-in and never push the old cursor or outbox.

**Refresh token rules**

- RFC 9700 requires public clients to use sender-constrained or rotating refresh tokens ([RFC 9700, 2.2.2 and 4.14.2](https://www.rfc-editor.org/rfc/rfc9700.html)). In Keycloak, rotation ("Revoke Refresh Token") and its reuse allowance are realm settings with no per-client override. The sister app left rotation off because its realm is shared with other clients. TimeCalendar has its own realm and can turn it on.
- The known cost: if the answer to a refresh is lost on weak campus Wi-Fi, the phone retries with the old token, and Keycloak treats it as theft. Allow one reuse, and test a dropped response before the beta. If that test fails, turn rotation off and record why.
- Only `invalid_grant` means "signed out". Timeouts, 429 and 5xx mean "try later". Getting this wrong signs everyone out during a one-minute Keycloak restart.

**Web**

- Quest uses the shared auth package with `sessionStorage` and no silent renewal (`quest/packages/player/src/lib/auth/runtimeConfig.ts:23-24`). That is the cheapest consistent choice, and the cost is signing in again for each new browser session.
- A session cookie held by the web server would be safer and friendlier, but it is new machinery. Leave this to the web researcher. Neither option needs a cookie banner, because authentication cookies are exempt ([CNIL guidelines](https://www.cnil.fr/sites/cnil/files/atoms/files/lignes_directrices_de_la_cnil_sur_les_cookies_et_autres_traceurs.pdf)).
- `timecalendar.app` sends no Content-Security-Policy (live headers). Once a browser holds a token and personal notes, add one, in report-only mode first. **GA.**
- Safari deletes script-written storage after 7 days of Safari use without interaction with the site ([WebKit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). For a web-only user the server is then the only copy, which is what raises the bar for backups.

### 4.5 Sign-in, linking and takeover

- The realm module sets `duplicate_emails_allowed = false` and `verify_email` to true by default (`platform/terraform/modules/providers/keycloak/app-realm/main.tf:12-16`, `variables.tf:64-68`). One sister app's realms override verification to false, so **do not copy that realm file**.
- Attack to prevent: someone registers with a victim's email and a password, never verifies it, and waits for the victim to arrive through Google. Keycloak's default first-login flow asks to confirm the link, then verifies by email or by re-authentication. Never enable the automatic linking step.
- `trust_email = true` for Google is acceptable, because Google verifies the address.
- Block sync until `email_verified` is true in the token, so an unverified account can store nothing.
- Key our account on `(issuer, sub)`. Emails change, and an address can be reassigned by a university.
- Many students will use a school address and lose it when they graduate. Suggest a personal address on the sign-up page, and allow the email to be changed. This is a support cost more than a security one.
- Keycloak's default profile requires first and last name. Override it to email only (R14).

**Apple sign-in cost.** Keycloak does not list Apple among its social providers. The [community extension](https://github.com/klausbetz/apple-identity-provider-keycloak) follows Keycloak minors closely (1.18.0 and later for 26.7 and later), and its table shows gaps between versions. It would sit in the image that serves every Lyro Lab app, so it can block a Keycloak upgrade for all of them. Its README does not mention token revocation. Apple says apps should revoke Sign in with Apple tokens on account deletion ([Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/)); without a stored token, the fallback is to delete the data and tell the user how to remove access by hand ([TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple), read through a search summary only). Keycloak's sender address must also be registered with Apple, or people who hide their email receive nothing.

This supports R17: email and password for the beta, then Google and Apple together once the Apple path is proven on preprod.

### 4.6 Calendar tokens and feed URLs

OBSERVED:

- `calendar.token` and `calendar.url` are plain text (`server/src/modules/calendar/models/calendar.entity.ts:26,35`).
- The public answer returns the token but not the URL (`server/src/modules/calendar/models/dto/calendar-for-public.dto.ts:4-12`). Keep it that way.
- The import DTO accepts a username and password (`calendar-custom-data.ts`), but the service stores `customData: null` (`calendar-sync.service.ts:81`). I did not check whether old rows still hold credentials. One read-only count by the owner answers it, and any found should be erased.
- A failed import stores the raw URL and the serialised error with its stack for 90 days (`calendar-sync.service.ts:208-222`).
- School feed URLs often contain a personal key, so the URL is a credential for the student's timetable.

What changes with accounts: today a database leak yields anonymous feeds. With accounts it yields "this email address, this school, this timetable, these notes". The rows are the same; the linking is what is new.

Cheapest controls:

- `account_calendar` references `calendar.id` by foreign key. Do not copy the token or the URL into account tables. **BETA**
- Keep the display name and school on the link row, so that if the calendar is erased the app can say "this calendar is gone, add it again" instead of showing nothing. **BETA**
- Send the token only in authenticated answers, never in a URL path, following the reasoning already written for the delete route. **BETA**
- Stop sending `calendarUrl` to the feedback board by default, or ask in the form. **GA**
- Hash tokens: **NO**. The server must return them to the student's other devices, so a hash cannot work.
- Encrypt the URL column with an application key: **LATER**. It helps only against a leaked dump, and dumps are encrypted already.

### 4.7 SSRF through imported URLs

OBSERVED:

- The classifier checks the scheme, the presence of a hostname and known web pages, and nothing about the address (`server/src/modules/fetch/calendar-source-classifier.ts:10,26-46`).
- The fetcher follows up to 99 redirects and sets no size limit (`server/src/modules/fetch/fetchers/ical-fetcher.ts:169`). axios has no default limit ([axios docs](https://github.com/axios/axios/blob/v1.x/docs/pages/advanced/request-config.md)).
- The error returned to the caller contains the original message (`server/src/modules/fetch/models/calendar-fetch-failure.ts:67-72`). `ECONNREFUSED` and a timeout read differently, which allows port scanning of the cluster.
- The endpoint needs no authentication and has no rate limit. No network policy covers TimeCalendar in the platform repo.

INFERENCE: this is a mostly blind, GET-only SSRF with an error oracle. From the pod it can probably reach Keycloak, Grafana, the metrics and log stores and Flipt. I did not test it, because that would have been a call against a live system.

Cheapest adequate control, in the order OWASP suggests ([SSRF cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)):

1. A custom DNS lookup on the HTTP agent that rejects private, loopback, link-local, carrier-grade NAT, multicast and IPv6 equivalents, applied to the address actually connected to. `upstream-domain.ts:27-65` already has most of the predicates, but it is used only for telemetry labels and lacks multicast, 100.64.0.0/10 and NAT64.
2. The same check on every redirect, at most 5 redirects, at most about 10 MB after decompression. Measure the largest real feed first.
3. A generic error for the user, with the detail kept in sanitised logs.
4. Egress network policy for the backend: public internet plus the named internal services. **GA**

IP literals in the URL do not go through DNS lookup, so check them explicitly.

### 4.8 Logs, traces, crash reports and push

OBSERVED:

- `sanitize-log.ts` removes URLs, emails, UUIDs, credentials and long opaque strings, and cuts values at 256 characters. An event title such as "Oncology appointment" would pass. The sanitiser is a safety net, not the control.
- The collector drops user email, name, client IP and user agent (`platform/kubernetes/clusters/do-fra1-cluster01/20-apps/observability/otelcol/collector.yaml`). Traces are kept 14 days, logs 15, metrics 30.
- The mobile client prints request bodies in development unless the path is in a list (`mobile/src/api/mutator.ts:113-132`). Sync paths must be added.
- Push payloads carry school timetable changes only.

Rules for sync code (BETA): log account id, counts, bytes, duration and result code; never a body, a title, or a validation error that echoes a value. The third one is the easiest to miss, because class-validator errors include the rejected value when configured to. Use the internal account id, not the Keycloak subject or the email.

Push for sync: version 1 does not need it, since the owner said no real time. If it is added later, send an empty "changed" hint and let the app pull.

### 4.9 Support staff access

There is one operator, so the realistic risk is a future support screen, not a rogue employee.

- Build no screen that shows notes. Support needs only: does this email have an account, last sync time, row counts, client version, last error code. **BETA**
- Reading content in the database is allowed only to solve a problem the person reported, with their agreement, and noted in the ticket. One paragraph in the runbook. **BETA**
- Bull Board shows job payloads behind basic auth (`server/src/main.ts:43-50`). This is why no personal text may enter a job.

### 4.10 Abuse and rate limits

- Limits per account (INFERENCE, to be tuned): 5,000 live rows, 2 MB in total, title 200 characters, notes 5,000 characters, batches of 200 rows, bodies of 256 KB on the sync route only.
- On limit, return a clear error per row and keep the row on the phone. Never drop it silently.
- Rate limit: 60 sync requests per minute per account, from `@lyrolab/nest-shared`'s Redis-backed module, which supports an identity key (`dist/rate-limit`). Set it to let requests through if Redis fails.
- Anonymous import: a high per-IP limit, for example 60 per minute, because a whole lecture hall imports on the first day of term from one address.
- `calendars/sync` takes an unbounded token list (`sync-calendars.dto.ts:4-5`). Cap it at a number no real user reaches. **BETA**

## 5. Operating it

### 5.1 Where the data would live today

OBSERVED in platform documents. I had no cluster access, so the live state may differ.

- `db-postgresql-fra1`: PostgreSQL 14, one node, `db-s-2vcpu-4gb`, about 29 GB, 21 databases including TimeCalendar (`platform/docs/projects/<another-app>-argocd/research/production-readiness.md:28-50`, dated 2026-09-30).
- TimeCalendar's preprod and production share that cluster (`platform/docs/runbooks/timecalendar-database-credential-rotation.md:39`), and one Redis instance split by database index (`timecalendar-production/values.yaml:1-6`).
- `PGSSLMODE: no-verify` (`:67`): encrypted, but the server's identity is not checked. DigitalOcean recommends `verify-full` ([DO](https://docs.digitalocean.com/products/databases/postgresql/how-to/secure/)). **GA**, low urgency on a private network.
- Data at rest is encrypted by DigitalOcean ([features](https://docs.digitalocean.com/products/databases/postgresql/details/features/)).

**The PostgreSQL 14 deadline.** PostgreSQL 14 has been unsupported since 2026-11-12 ([PostgreSQL](https://www.postgresql.org/support/versioning/)). DigitalOcean says that from that date it upgrades remaining clusters to the highest version from 15 to 18 that passes its checks, with several restarts, and that these upgrades "do not follow the cluster's maintenance window" ([DO notice](https://docs.digitalocean.com/release-notes/upcoming/postgresql-14-eol/)). I found no commit in the platform repo that upgrades it. Either it has already happened, or 21 databases, possibly including Keycloak's, can restart at any moment.

### 5.2 Backups

| Layer | Today | Needed | Gate |
|---|---|---|---|
| Point in time, 7 days, by forking the cluster | Exists, included in the price | A written TimeCalendar procedure | GA |
| Daily encrypted dump outside the cluster | None for TimeCalendar | Platform pattern: `age` encryption, Spaces bucket, NAS pull, 30-day expiry (`platform/docs/backup-strategy.md`) | GA |
| Logical dump and restore rehearsal | None found | Once, on preprod data | BETA |
| Full drill from a production fork | None found | Once, timed, then once a year | GA |
| `BACKUP.md` | None for TimeCalendar or Keycloak | One each. The strategy says "An undocumented hole is a bug" | GA |

Why the dump matters although DigitalOcean keeps backups: destroying a cluster destroys its backups ([DO](https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/)). One bad Terraform apply or a closed account would take both.

Nothing has to be invented. The sister app has a restore drill (`platform/.github/scripts/<sister-app>-restore-drill/`) and a model `BACKUP.md`; another service has a dump CronJob to copy.

**Recovery targets I propose**

- **Recovery point: 5 minutes** within the last 7 days, and **24 hours** from the offsite dump. Five minutes is what point-in-time recovery is expected to give, and it is the sister app's target. It has not been measured.
- For phone users the real loss is close to zero, because phones re-push. For a web-only user it is the full gap. That is the case that sets the target.
- **Recovery time: 4 hours** in the daytime. The app keeps working from local data, so this is generous and honest for one operator.

### 5.3 Shared or dedicated cluster

| | Shared (today) | Dedicated 2 GB |
|---|---|---|
| Extra cost | None | About $30 a month |
| Recovery point | 5 minutes | 5 minutes |
| Restore | Fork 29 GB and 21 databases, then extract one | Fork only TimeCalendar |
| Other apps' effect on us | Shared connections, restarts and disk | None |
| Precedent | Current state | `<sister-app>-pg-fra1`, created because the shared cluster's "connection slots other apps need" (`platform/terraform/envs/infra/<sister-app>-database.tf:2`) |
| Fits "no paid subscription" | Yes | Needs the owner's agreement |

My technical preference is the dedicated cluster. The cheapest **adequate** control is the shared one, properly documented and drilled. So: beta on shared, then decide with the measured restore time.

If a dedicated cluster is created: a 2 GB node allows 47 connections ([DO limits](https://docs.digitalocean.com/products/databases/postgresql/details/limits/)). I found no pool size set in the server. INFERENCE: with the usual driver default of 10 per pod, 3 pods plus one extra during a rollout plus preprod can approach that. Set the pool size explicitly. The same page says new Standard clusters on some accounts cannot add a standby, so do not promise high availability.

### 5.4 Keycloak

- One Keycloak serves every Lyro Lab app: 2 replicas, database `lyrolabkeycloak`. A theme change rolls without downtime, and a minor upgrade stops sign-in for about a minute (`platform/docs/runbooks/lyrolab-keycloak-upgrade.md`).
- The only backup I found documented is a manual dump on upgrade day (`:28`), plus whatever the managed cluster keeps. The runbook does not say which cluster that is.
- **If Keycloak is down:** the app works. Sync continues until the 5-minute access token expires, then pauses. Nobody is signed out, provided the client follows the `invalid_grant` rule in 4.4. New sign-ins fail with a clear message.
- **If Keycloak loses recent data:** see 6.3. This is the worst case for a web-only user, so its backup matters as much as ours.
- The signing keys are cached by the API, so a short outage does not reject valid tokens. INFERENCE from how such libraries usually work; test it by stopping Keycloak locally.

Needs: `BACKUP.md` and inclusion in the daily offsite dump (**GA**), a probe on the TimeCalendar realm (**BETA**; the existing one watches another realm, `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/observability/vmagent/values.yaml:70`).

### 5.5 Alerts and dashboard

OBSERVED: TimeCalendar has four dashboards and **no alert rule** (`platform/terraform/envs/observability/timecalendar.tf`). Email routing for its folder is already set up and not muted (`contacts.tf`, policy TIM-204), so a new rule delivers at once. The sister app's rules show the expected form: severity `ticket` or `page`, a `for` of 10 to 15 minutes, and a runbook link (`<sister-app>.tf:106-180`).

| Alert | Condition (starting point) | Severity | Gate |
|---|---|---|---|
| Sync errors | 5xx above 5% for 15 minutes, with at least 20 requests | ticket | BETA |
| Sign-in unavailable | Realm discovery probe fails for 5 minutes | page | BETA |
| Account deletion failing | Any deletion unfinished after 1 hour | ticket | BETA |
| Sync down | 5xx above 50% for 10 minutes | page | GA |
| Backup missing | Last good dump older than 26 hours | ticket | GA |
| Retention job missing | No successful run in 26 hours | ticket | GA |
| Refresh failures | `invalid_grant` rate 5 times the weekly norm | ticket | GA |
| Database | Disk above 80%, or connections above 80% | ticket | GA |
| Forgotten switch | Sync paused for more than 24 hours | ticket | GA |
| Epoch mismatch | More than a handful of clients report one | ticket | GA |

Nothing here should wake anyone at night except sign-in and sync being fully down. Even then the app works, so daytime handling is acceptable.

One new dashboard, "Cloud sync": active accounts per day, sync requests by result, p95 duration, rows pushed and pulled, conflicts, rejected rows by reason, lag between push and pull, accounts created and deleted, and the state of each switch. Never label a metric with an account id.

### 5.6 Capacity

I found no user count in the repos, so this is INFERENCE from assumed sizes.

- 100 synced rows per active user at about 400 bytes is 40 KB. Ten thousand accounts is about 400 MB, and roughly twice that with indexes. The cluster holds 29 GB today.
- 10,000 active accounts syncing 10 times a day average about 1.2 requests per second, perhaps 10 at the Monday 08:00 peak. The existing 3 replicas should carry that.
- The realistic danger is synchronised traffic: every phone retrying at the same moment after an outage. Add random jitter and exponential backoff to the client, and honour `Retry-After`. **BETA**, because old clients cannot be fixed later.
- First sync after a restore is a full pull for everyone. Page it, and let the read-only switch spread the load.

### 5.7 Cost

| Item | Monthly |
|---|---|
| Keycloak realm, API, queues, dashboards | $0, existing capacity |
| Offsite dumps | About $0. The [Spaces plan](https://docs.digitalocean.com/products/spaces/details/pricing/) is $5 for 250 GiB across all buckets, and backup buckets already exist |
| Verification emails through SES | Cents |
| Restore drill | A few dollars per run. The fork is billed only while it exists |
| Dedicated 2 GB database, optional | [$30.45](https://www.digitalocean.com/pricing/managed-databases) |
| Standby, optional and maybe unavailable | About $30 more |

The real cost is the operator's time: account questions, forgotten passwords, "my notes disappeared". Before launch, prepare the three support answers and the account status lookup in 4.9.

### 5.8 Switches during an incident

The app is local-first, so pausing sync loses nothing. That makes an aggressive switch safe.

| Switch | Effect | Default |
|---|---|---|
| `cloud-sync-enabled` | Off: sync routes answer 503, code `SYNC_PAUSED`, with `Retry-After` | off |
| `cloud-sync-writes-enabled` | Off: pulls work, pushes answer 503, phones keep their queue | on |
| `cloud-sync-signups-enabled` | Off: existing accounts work, no new ones | off |
| Minimum client version | Older versions get "update to resume sync" and stay fully usable locally | none |
| Per-account block | One account is refused, for abuse or a corrupted loop | none |

- `isEnabled` never throws and falls back to the last known value, then to the default. A change reaches the pods in about 10 seconds (`server/src/modules/feature-flag/README.md`). The registry is empty (`feature-flags.ts`) and Flipt is off in production (`timecalendar-production/values.yaml:127-129`), so either turn Flipt on or use the local `feature_flag` table. The table is enough for the beta.
- With a default of "off", a full loss of the flag source pauses sync. That is the right failure for this feature.
- Deletion and export must **keep working while sync is paused**, because they are legal rights.
- The anonymous calendar routes, import and notifications must not read these flags. Add a test that turns everything off and runs the anonymous journey.
- Client behaviour when paused: a quiet "Sync paused" line on the sync screen. No banner, no error.

Migrations run at boot (`RUN_MIGRATIONS: "true"`, `:68`), so a rollback runs old code on the new schema. Keep sync migrations additive for at least one release.

## 6. Restoring to an earlier point

This is the part most sync designs forget, and it must influence the protocol before the first release.

### 6.1 What goes wrong

Say the database is restored from 14:00 to 13:00, and a phone holds cursor 1000 while the restored server is at 900.

1. The phone asks for changes after 1000 and gets none. It believes it is up to date.
2. The server hands out 901 to 1000 again for **different** changes. The phone never sees them. This is silent, permanent divergence.
3. The phone's changes from 13:00 to 14:00 were acknowledged, so it will not send them again. They are lost on the server although the phone still has them.

### 6.2 What to build

- A **server epoch**: a random id stored in the database and included in every cursor. A mismatch returns a distinct `RESYNC_REQUIRED` code. **BETA**
- On that code the client sets its cursor to zero, pulls everything, merges with the normal conflict rule, then **pushes every local row and tombstone the server lacks or holds in an older version**. **BETA**
- It must not wipe itself. Google Calendar's guide tells clients to wipe their store when a sync token is invalid ([Google](https://developers.google.com/workspace/calendar/api/guides/sync)). That is right for a read-mostly mirror of a server that never loses data. Here it would destroy the only surviving copy.
- Clients therefore keep acknowledged tombstones for at least 30 days, longer than the 7-day recovery window. Otherwise deleted items come back. This is separate from the server's 180 days in 2.4, which covers phones that were offline.
- The restored database contains the **old** epoch, so the runbook must change it by hand before traffic returns. As a second guard, the server answers `RESYNC_REQUIRED` when a cursor is higher than its own maximum. That catches a forgotten step only until the counter overtakes, so the manual step stays mandatory.

### 6.3 Keycloak and our database can be restored separately

| Restored to an earlier point | Effect | Response |
|---|---|---|
| Our database only | Accounts created since are missing here but exist in Keycloak | The first authenticated call re-creates the account row with the same subject, and phones re-push |
| Keycloak only | New accounts are gone. The same email signs up again and gets a **new** subject, so it sees an empty account | Restore ours to the same time. For stragglers, move rows by hand after checking the email |
| Both, same time | Consistent | Normal procedure |

**Do not** write a clean-up job that erases accounts whose Keycloak user is missing. After a Keycloak restore it would erase valid users. It is a natural idea and it is dangerous.

### 6.4 Deleted accounts must stay deleted

The CNIL asks for deletion in backups too, or a mechanism that prevents erased data from being restored ([CNIL](https://www.cnil.fr/fr/preparer-lexercice-des-droits-des-personnes)). Editing backups is unrealistic, so use the mechanism:

- On each erasure, write a small object to the backup bucket: an HMAC of issuer and subject, the date, and the type (account, or cloud data only). Expire it after 40 days, longer than the oldest dump.
- Use a dedicated key. Tasks uses the Keycloak admin secret for its one-hour marker, which is fine for an hour but breaks a 40-day ledger when that secret is rotated.
- After any restore, and before opening traffic, replay the ledger on **both** the app database and Keycloak.

### 6.5 Runbook outline

1. Turn on the sync pause. The app keeps working.
2. Choose the timestamp. Record it with the reason.
3. Fork the cluster at that time. Never restore in place, because 20 other databases share it.
4. Dump only the TimeCalendar database from the fork and load it into a new database.
5. Decide whether Keycloak needs the same treatment (6.3).
6. Replay the erasure ledger. Count and check.
7. **Change the epoch.**
8. Validate: migrations, row counts, and one test account with a real phone and the web.
9. Point the app at the new database, open pulls, watch, then open pushes.
10. Destroy the fork. It holds personal data and costs money.
11. Decide whether this is a personal data breach. **Loss of availability or integrity counts, not only leaks.** Record it either way.

## 7. Observed, inferred, not checked

**Observed**: every code and platform citation above; the live policy page and response headers of `timecalendar.app` and `sso.lyrolab.fr`; the vendor and regulator pages linked, except where a line says otherwise.

**Inferred**: the likelihood and impact ratings; the capacity numbers; the proposed limits and thresholds; the reach of the SSRF; the DPIA being borderline; connection pool defaults; key caching during a Keycloak outage.

**Not checked**

- The live version of `db-postgresql-fra1`, and which cluster holds `lyrolabkeycloak`. No cluster access.
- The number of users, calendars and devices. I found no figure in the repos.
- Whether old `calendar.customData` rows still contain school credentials.
- Whether SSRF works against the live cluster. I deliberately did not try.
- How Keycloak treats a rotated refresh token after its own database is restored to an earlier point. Test it in the drill.
- The text of article 45 of the French data protection act (HTTP 403). I relied on the CNIL's description of it.
- The full text of Apple TN3194 (page rendered only its title; I used search excerpts).
- The running Keycloak version, needed to pick an Apple extension version.
- I ran no tests and started no environment.

## 8. Main sources

All opened on 2026-12-23. Other links are inline.

| Topic | Source |
|---|---|
| PostgreSQL support dates | https://www.postgresql.org/support/versioning/ |
| DigitalOcean PostgreSQL 14 end of life | https://docs.digitalocean.com/release-notes/upcoming/postgresql-14-eol/ |
| DigitalOcean restore, limits, prices, SLA | https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/ , https://docs.digitalocean.com/products/databases/postgresql/details/limits/ , https://www.digitalocean.com/pricing/managed-databases , https://www.digitalocean.com/sla/databases |
| Apple account deletion, guidelines, privacy label | https://developer.apple.com/support/offering-account-deletion-in-your-app/ , https://developer.apple.com/app-store/review/guidelines/ , https://developer.apple.com/app-store/app-privacy-details/ |
| Google Play deletion and Data safety | https://support.google.com/googleplay/android-developer/answer/13327111 , https://support.google.com/googleplay/android-developer/answer/10787469 |
| CNIL: minors, retention, rights, breach, DPIA | Linked in section 2 |
| OAuth security practice | https://www.rfc-editor.org/rfc/rfc9700.html |
| Keycloak rotation, linking and token binding | Context7 `/keycloak/keycloak`, https://github.com/keycloak/keycloak/blob/main/docs/guides/securing-apps/dpop.adoc |
| OWASP object-level authorisation and SSRF | https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization , https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html |
| Invalid sync tokens | https://developers.google.com/workspace/calendar/api/guides/sync |

## What would change my mind

- **Contract basis (R9):** a lawyer saying that a free optional feature for 15 to 17 year olds needs consent. We would then need a parent step under 15 and a consent record.
- **No age gate:** evidence that many users are under 15 (collège pupils), or a new French or store rule that covers non-social apps.
- **Shared database (R18):** a drill slower than 4 hours, connection exhaustion, or the forced upgrade causing an outage. Any one of them justifies $30 a month.
- **Rotation on (4.4):** the dropped-response test signing people out. A silent sign-out is worse for this app than a small gain against token theft.
- **180-day idle limit (R16):** evidence of shared or lost phones being a real problem, or the discovery that Keycloak's offline session table grows too fast.
- **No row-level security:** more than one team writing queries, or sharing between users coming into scope. Sharing would change most of section 4.
- **Email and password first (R17):** the Apple extension proving stable on preprod, with revocation working. Then launch with all three.
- **Offsite dumps at GA rather than BETA:** a beta that includes web-only users. They have no second copy, so the dump would move to BETA.
- **The urgency of SSRF:** proof that a cluster-level control I could not see already blocks private egress.

## Open questions

| # | Question | My default |
|---|---|---|
| Q1 | Which PostgreSQL version does `db-postgresql-fra1` run now? | Owner checks this week. If it is 14, schedule the upgrade at once |
| Q2 | Is a dedicated database at about $30 a month a "paid subscription" in the owner's sense? | Yes, so stay shared for the beta and decide after the drill |
| Q3 | Should a lawyer read the new policy and terms? | Yes, one short review before general release, not before the beta |
| Q4 | Which sign-in methods at launch? | Email and password in the beta, then Google and Apple together |
| Q5 | What does a signed-in student see when the session expires? | A quiet "Sync is off, sign in to resume" on the sync screen only. This is not a nudge to people without an account |
| Q6 | How long can a phone stay offline and still merge cleanly? | 180 days, used for tombstones and the session limit. After that, a full resync that keeps local data |
| Q7 | Does deleting the account erase the school calendars too? | No. Remove the links and let the inactivity job clean up. Say so in the policy |
| Q8 | Do other devices keep their local copy after an account deletion? | Yes, and the confirmation screen says it |
| Q9 | Should push tokens be linked to accounts? | No in version 1. It keeps the Apple label simpler and is not needed |
| Q10 | Does the feedback board need the calendar link in contact messages? | Only for failed imports, and the form says so |
| Q11 | Are the feedback board and TimeCalendar run by the same legal entity? | Assume yes, and name it in the policy anyway |
| Q12 | Flipt or the local flag table for the switches? | The local table for the beta, Flipt when the platform enables it |
| Q13 | Can under-15s use sync? | Only with a parent's agreement, stated in the terms and not verified |
| Q14 | Who acts on an alert when the owner is away? | Nobody. The app works without sync, so daytime handling is accepted and written down |
