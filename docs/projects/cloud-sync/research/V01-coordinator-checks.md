# V01. Claims checked by the coordinator

Checked on 2026-12-23 by the planning agent, separately from the reports. Repository evidence and public sources only: no live system, database or cluster was touched, and no exploit was run.

## 1. Shared Keycloak and CVE-2026-127227

**Solved on 2026-12-23:** the shared Keycloak runs 26.8.4.

| Fact | Evidence |
| --- | --- |
| Severity critical, CVSS 9.6. It concerns accounts that sign in through an outside provider | [GHSA-rhfc-r2wr-85hh](https://github.com/advisories/GHSA-rhfc-r2wr-85hh), read through GitHub's advisory API |
| Fixed in 26.8.3, published 2026-12-15 | [Keycloak 26.8.3](https://www.keycloak.org/2026/12/keycloak-2683-released) |
| Latest is 26.8.4, published 2026-12-21, with 18 more security fixes | [Keycloak 26.8.4](https://www.keycloak.org/2026/12/keycloak-2684-released) |

**What this means:** every Google and Apple user of TimeCalendar will have such an account, so the project needs 26.8.3 or later. That is
the case today.

## 2. Is the calendar purge and hard delete live in production?

**Verdict: no. R10 K3 is right, and R03 B3 and R06 D1 and D4 are wrong about production.**

- Production is pinned to `main-c7e9d910` (`platform`, `20-apps/timecalendar-production/values.yaml`).
- `git merge-base --is-ancestor acaaaf08 c7e9d910` fails, so #706 is not in that build.
- `SYNC_CALENDARS_CRON` is empty in preprod and production, so the server does not refresh calendars on its own.

**Consequence:** the meaning of "delete calendar" can still change before any released app depends on it.

## 3. Calendar delete authorisation

**Verdict: confirmed in code.** `POST v1/calendars/delete` on `main` needs only the calendar token (`server/src/modules/calendar/controllers/calendar-v1.controller.ts`).

## 4. Calendar import can reach private addresses

**Verdict: confirmed by code search only.** `server/src/modules/fetch` has no check that refuses private or internal addresses. I did not test what is reachable from the cluster.

## 5. Nightly mobile device tests

**Verdict: failing.** `gh run list` shows the last six scheduled runs of `ci-mobile-e2e.yml` on `main`, 17 to 22 December, all failed. R11 dates the start to 2026-11-17, which I did not check. `ci-mobile.yml` passed on its last push to `main`, 18 December.

## 6. Can we make sure an update without sync never reaches a synced phone?

**Verdict: yes. One line in a new `mobile/fingerprint.config.js` changes the runtime version.** C02 (section 5.7) left this unproven, and R11, X05 and C01 all depend on the answer.

- `mobile/app.config.ts` uses `runtimeVersion: { policy: "fingerprint" }`. In `expo-updates` 58.0.23, `resolveRuntimeVersionAsync` calls `createFingerprintAsync` from `expo/fingerprint` and passes only `platforms` and `ignorePaths`.
- `expo/fingerprint` is `@expo/fingerprint` 0.22.0, which loads `fingerprint.config.js` from the project folder and accepts `extraSources`.
- I ran that exact library with the same options on two small probe projects. They differ only by one `extraSources` entry. The hashes differ, and the entry is listed among the sources.

**Consequence:** v4.0 can already contain `expo-secure-store` and the second URL scheme, and the first release with sync can still get a runtime of its own. An over-the-air rollback can then never bring back a bundle that knows nothing about sync. The cost: from that merge, v4.0 installs stop receiving updates from `main`, as with any native change.

**Not checked:** the same comparison on the real `mobile/` project, and the iOS and Android CI builds. The first ticket that adds the file must compare both values in CI.

## 7. Two form bugs that sync would expose

**Verdict: both confirmed in code.** Found by A02, A03 and A04. They need an online second device, nothing more.

- **An open form puts old values back.** `buildEventFromForm` (`mobile/src/features/personal-events/form/build.ts:16-33`) returns every field from the values the form opened with, and `upsert` writes the whole row (`personal-events/data/repository.ts:53`). If a sync changes the title while the form is open, saving another field restores the old title. No capture method avoids it, because the row really changes.
- **An open subject editor restarts.** Its React key contains `updatedAt` (`subject-customization/ui/subject-editor-screen.tsx:51`). If a sync renews that column, the text being typed is lost.

**Consequence:** every form must save only the fields that differ from the values it opened with, and must never restart over unsaved text. This has to be in the installed app before the first synced record.

## 8. Push registration asks for no proof of access

**Verdict: confirmed in code, low risk.** `createOrUpdateSubscription` (`server/src/modules/notification-subscription/services/notification-subscription.service.ts`) looks calendars up by id and accepts them without their token. The ids are random UUIDs, so an attacker must first learn one. Sync would send those ids to more devices of the same student, not to other people.

## Still open

| Claim | Why it matters |
| --- | --- |
| Live PostgreSQL version of TimeCalendar's cluster | Documents disagree between 14 and 18. PostgreSQL 14 reached end of life in November 2026 |
| Share of production calendars with random or missing event ids | Above about 5%, X02 would reconsider matching on the server |
| Support inbox: requests about sync or a new phone | The only direct measure of demand not yet looked at |
