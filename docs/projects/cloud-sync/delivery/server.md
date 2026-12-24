# Delivery receipt: engine and server

Run `cloud-sync-server-1`, generation 1. Backend: T3 Code delegated tasks, at most 3 workers at once. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

| Ticket | Depends on | Status | Attempt | Pull request | Merged as | Review |
| --- | --- | --- | --- | --- | --- | --- |
| T50 | T04 | merged | 1 | #741 | `0920a76a` | R1, round 1: `change needed`, corrections C1 to C10 |
| T51 | none | merged at `692bb9a0`, all 23 checks green | 1 | #745 | `b0d4eeb9` | R1, round 1 on `c52cc6c6`: `change needed`, tables good |
| T50 corrections | T50 | merged | 1 | #749 | `e4b9b4cb` | Check of the first head: `change needed`, repaired and read by the orchestrator |
| `exam` on `personalEvent` | T50 | merged | 1 | #754 | `da026ca2` | Read by the orchestrator |
| Add a missing calendar again, contract | T50 | merged | 1 | #794 | `7cce4234` | Advisor on the decision, below |
| T19 | T50 | merged, proofs read by the orchestrator at `f1a2ac3f`, 40,000 scripts with new seeds and the 58 bugs played again | 1 | #780 | `a998a42f` | R2 |
| T19, add a missing calendar again | #780, #811 | open at `7102215b`, 800,000 scripts and the 62 bugs, code read by the orchestrator. Waits for #811 | 1 | #812 | | R2 |
| T42 | T50 | merged, proofs read by the orchestrator at `3345917a` | 1 | #755 | `4b163648` | R2 |
| T20 | T50, T51 | merged, code and proofs read by the orchestrator at `b888819d`, tested again on the latest main | 1 | #769 | `61ee40937` | R2 |
| T16 | T51, T53 | merged, proofs read by the orchestrator at `98932e6c` | 1 | #768 | `a5b84a02` | R2 |
| T17 | T51, T53 | merged, proofs read by the orchestrator at `8909066d` | 1 | #783 | `c7c226bf` | R2 |
| T21 | T50, T51 | merged, code and proofs read by the orchestrator at `1cf79b8a` | 1 | #797 | `4e8e03a9` | R2 |
| T36 | T51 | building from `4e8e03a9` | 1 | | | R8. Its platform part before it is handed over |
| T54 | T19, T42, T16, T20, T21 | building from `c7c226bf`: first the half with the model, then the real server | 1 | | | Its own, before the merge |
| Leaving an account that may lack what was sent, found by T54 | #780 | in checks at `5c306473`, code read by the orchestrator, the failing script of T19 passes on it | 1 | #811 | | T54 |
| R2 review, round 1 | the six tickets of the group | done: `change needed`, seven findings, below | 1 | | | |
| R2 review, rounds 2 and 3: each request reaches only its own account, cost of one person | round 1 | round 2 declined by Codex without reading anything. Round 3 by Gemini 4 Neon, running on `4e8e03a9` | 2 | | | |
| R2 repairs, server | R2 | in checks | 1 | #813 | | R2, last round |
| An account named that exists nowhere, contract | none | this pull request, tests of both paths | 1 | | | R2, last round |
| R2 repairs, engine | #812 | building | 1 | | | R2, last round |

Request keys: `cloud-sync-server-1-<ticket>-a<attempt>`, and `-review-r<round>` for reviews.

**Next action:** merge #811, then #812. Give the findings of R2 to T54. Then the last round of R2 on the repairs.

## Code only

This thread and its workers write code only. Production, the cluster, the shared login server, real secrets, consoles and spending belong to
the thread "Sign-in setup".

- A pull request in the platform repository (T36) is written, tested with stand-ins and reviewed here, then handed over with its link, what it
  changes and what to run after the merge. This thread never merges it.
- A new secret or setting is read by name, tested with a fake value, and the feature stays off without it. The setup thread receives the name
  and the purpose.
- A ticket is finished when its code is merged or handed over.

| Run still open, done by the setup thread | Ticket | Handed over | Result |
| --- | --- | --- | --- |
| Each support workflow, once on preprod | T36 | not yet | |
| Monthly job for unused accounts, on preprod | T17 | not yet | |
| Warning mail from the real sender | T17 | not yet | |
| Withdrawal at Apple with a real token | T17 | not yet | |

| Setting needed | Purpose | Ticket | Sent to the setup thread |
| --- | --- | --- | --- |
| `ACCOUNT_SWITCHES_DEFAULT` | A switch without a row in the table. Absent until T39 | T16 | yes |
| `OIDC_CLIENTS` | The client ids of our apps | T16 | yes |
| `KEYCLOAK_ADMIN_CLIENT_ID`, `KEYCLOAK_ADMIN_CLIENT_SECRET` | Erase a login, end sessions | T17 | yes |
| `APPLE_SIGN_IN_CLIENT_ID`, `APPLE_SIGN_IN_KEY` | Withdraw the consent at Apple | T17 | yes |
| `ACCOUNT_KEPT_LOGINS` | Logins no job erases | T17 | yes |
| `ACCOUNT_DELETION_HASH_KEY`, `DELETION_RECORD_S3_URL` | The deletion records | T17 | yes |
| `ACCOUNT_SMTP_URL`, `ACCOUNT_SMTP_FROM` | The mail about an unused account | T17 | yes |
| `ACCOUNT_DELETION_CRON`, `UNUSED_ACCOUNTS_CRON`, `UNUSED_LOGINS_CRON` | The jobs of deletion. Empty: never | T17 | yes |
| `SYNC_CLEANUP_CRON` | The daily cleanup of sync. Empty: never | T20 | yes |

## Facts from other threads

- T53 is merged as `85e3c7b1` (#743): `pnpm worker up` starts a local Keycloak, a mailbox and stand-ins for Google and Apple, described in
  `server/README.md`. T16 and T17 run against it, so test tokens are not needed as a replacement.
- T16: an access token carries several audiences. The guard checks that `app` is in the list.
- T17: the Apple token is read with the client `account-deletion` through version 2 of Keycloak's route, with the token of the second sign-in,
  after the same checks as any other token. The role `read-token` is not used. #746 corrects D07, T16 and T17: read them after its merge.
- #747 repaired the login server: `node server/keycloak/tokens.mjs --new --method google|apple` works. A worker removes each test realm it makes
  with `--drop-realm`. Nobody starts or stops the shared login containers with `docker compose`, nor uses `--reset-realm`, which removes
  everybody's local students and sessions.

- T02 (#752): after a change of `openapi.json`, run `./openapi/generate-web-client.sh` and commit the result. CI replays recorded requests of
  the installed apps and compares the API with the released one. A wanted break is one line in `openapi/released/accepted-breaks.txt`.
- T35 (#763): `web/src/modules/privacy-policy/retention.test.ts` compares the privacy policy with the `RETENTION_*` constants of the server. A
  ticket that adds one replaces `waitsFor` by `constant` there and updates `published-texts.md`, in the same pull request.
- `calendar-sync-telemetry.test.ts`, "keeps every request child bounded", failed once and then passed. Seen again: tell "Login, operations and texts".

- T39, from T16: `OIDC_ISSUER`, `OIDC_AUDIENCE` and `OIDC_CLIENTS` go in the deployment values of each environment, under
  `components.backend.env`: preprod and production use the company chart, not `k8s/timecalendar`. #775 (`dfa24dbcf`) added them to
  `k8s/timecalendar`, which deploys nothing today, so it has no effect. T17 and T20 add nothing to that chart; their settings go to
  "Sign-in setup" as a list. The four flags must exist in Flipt before Flipt is enabled for an environment.
- #782 (`436d1953c`): `GET /v1/account` answers during a pause and for a blocked account, because the website needs the id to delete (D11). Announced to Phone,
  Website and T19. T17: after the erasing transaction is committed, no refusal code; `410 ACCOUNT_DELETED` on a repeat means it is gone.
- With the next pull request: `server/src/modules/feature-flag/README.md` line 80 also names the `k8s/timecalendar` chart, correct it.

- From T20: `RETENTION_DELETED_ITEM_TEXTS_DAYS` (30) and `RETENTION_ACCEPTED_CHANGES_DAYS` (180) have safe values when absent.
  `SYNC_CLEANUP_CRON` must be set before sync is switched on. T54 calls `SyncService.sync(account, body, now)`. A browser cannot read
  `Retry-After` from our API, because CORS does not expose it: given to T21.

## Verdicts

- Corrections C1 to C10 of the sync contract: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-contract-r1, round 1), 2026-12-24; mandate: "auto until the end"; evidence `0920a76a`. All edits taken. Two
  proposals changed: a deletion of a merged calendar is not redirected, and edits are applied on the last page only.
- Adding again a calendar that the server no longer has: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-calendar-link-r1, round 1), 2026-12-24. Recorded in D02, D05 and `design.md` by #794.
- Four findings of the simulator (pages, sent again, damaged device, two copies): `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-simulator-findings-r1, round 1), 2026-12-24. Recorded in the same documents by #780.
- Three rare cases after a restore, found by T54: `approve_with_edits` by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-leaving-r1, round 1), 2026-12-24; mandate: "auto until the end". (1) An account named that exists nowhere is
  `ACCOUNT_NOT_STARTED`: recorded in `design.md`. (2) #811 stays as it is, without one more sentence on the screen. (3) Two backups restored in
  the wrong order can lose a later value: accepted, with a strict exception in the simulator, recorded in D02 and D11 by T54.
- To hand over: a stale tab that signs out can end the session of the next person. The web sign-out names the person (T34, T57).

## Notes from T51 for the tickets after it

- T16: look at `closed_account` again after inserting an account, because a deletion can happen at the same moment. The configuration answer
  depends on the version header and is cached: send `Vary`. When the login server is down, answer 503 without a code of ours: the device tries later.
- T16 and T17: starting and deleting an account wait for each other by login, also when no account row exists yet, and look again after the lock.
- T17: constants for the account (24 months), the warning (30 days before), `closed_account` (400 days, and 1 day for the person) and a login
  without an account (30 days). The published text promises 30 days between the email and the deletion: the job erases only when both the 24
  months and 30 days since the email have passed, because the 24th month can have 28 days. The test of T35 compares days, so the period in
  months needs one more line there.
- T20 and T21: a calendar in `/v1/sync` is a `CalendarOnServer`, where `schoolId` can be null. Never send null through `CalendarForPublic`: the
  installed Flutter app reads that field as never null, and the routes of today leave it out.
- T20: the number of full downloads counts only what the server sees by itself (position 0, other epoch, difference of count). The document can say which
  names come with each status of a result.
- T19 adds two shared storage cases (30 in all): calls take effect in the order they were made, and the task of a removed event stays with its
  new owner. Told to "Phone" and "Website".
- T54, from T42: the result of the comparison holds `offer` and `dropOffer`, and `doNotAdd` erases the offers. The engine does not create them a
  second time. An account erased by a restore is known only by `stopped.reason`. The engine checks `memory.server` itself. Rows moved to a merged
  calendar use `newId` until T19 exports its id function. Closing an offer once its event is back is done in T54. Speed on a real phone is not
  measured: 10,000 items took 107 to 537 ms with `node --jitless`.
- R2, from T17: after a long pause, an account already warned can be deleted at the first run. After a restore of the database, the job for
  unused logins could erase the login of an account that the restore lost.
- R2, from T21: the yearly job deletes links of removed calendars. Look at its locks beside a deletion of an account.
- T36, from T17: call `AccountDeletionService.finish(id)` and `deleteNow({ id, issuer, subject })`.
- T36, from T21: to bring back a removed calendar, clear `deletedAt` on the record and on its `account_calendar` row, under the lock of the
  account, within 30 days. The unique index refuses it if the same calendar was added again. When the calendar left the server, the item shows none.
- R2, from T42: edge case 6 (one group through two links) has no test of its own. It gives two calendars, as case 7.
- T36: two accounts can have the same support code. The command shows both and asks for more.
- T27, phone thread: the generated client loses `Retry-After`.

## R2, round 1

Reviewer: Codex, `gpt-6.3-astra`, high, on `4e8e03a9`, task `cloud-sync-server-1-R2-review-r1`. Verdict: not ready for real students
before the repairs. The switches stay off.

| Finding | Decision |
| --- | --- |
| A late "account deleted" answer erases the next account of the same browser | Repaired in the engine |
| The 501st unsent edit of one field forgets the first id, and an old text can win after a change of clock | Repaired in the engine |
| Bringing back the text of a task does nothing when its event is gone too | Repaired in the engine |
| After a restore, a warning email already answered can delete an active account | `forgetWarnings()` in #813, called by the command after a restore (T36) |
| The task of a refused event stays after the event is deleted | #813 |
| Storage of deletion records down for more than two days, then a restore: an older account of that person is missed | Accepted: it needs two restores and an outage. The metric shows it, and the procedure of T36 says who acts |
| A login can stay after the replay of deletions | Accepted: it holds no content, and the job of unused logins erases it. In the procedure of T36 |
| A pause during the 30 days of a warning | #813 |
| The job of unused logins after a restore | Off before the server opens again: procedure of T36 |
| Edge case 6 has no test of its own | T54 |
