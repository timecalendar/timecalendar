# Delivery receipt: engine and server

Run `cloud-sync-server-1`, 2026-12-24 to 2026-12-26. Backend: T3 Code delegated tasks, at most 3 workers at once. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

**State: the ten tickets are on `main`, and so is every repair that was needed before accounts open. Accounts are on in
preprod since 2026-12-26 (T39) and off in production.** What another thread still has to do is in [Before accounts open](#before-accounts-open).

## Tickets

| Ticket | Pull request | Merged as | Review |
| --- | --- | --- | --- |
| T50, the sync contract | #741, corrected by #749, #754, #794 | `0920a76a` | R1: `change needed`, corrections C1 to C10 in #749 |
| T51, tables and routes | #745 | `b0d4eeb9` | R1: `change needed`, repaired |
| T42, one comparison repairs and joins | #755 | `4b163648` | R2 |
| T16, an account starts when asked | #768 | `a5b84a02` | R2 |
| T20, the server keeps the records | #769 | `61ee4093` | R2 |
| T19, the engine and its simulator | #780, #812 | `a998a42f` | R2 |
| T17, deleting an account | #783 | `c7c226bf` | R2 |
| T21, calendars that others may share | #797 | `4e8e03a9` | R2 |
| T36, support without reading notes | #817 | `9c85ce3e` | R8: repaired in #844 by the thread "Login". The platform part was reviewed here and merged by the setup thread |
| T54, joining and leaving, with the model | #824, #860 | `3b89b364` | Its own, three rounds |
| T54, the stricter judge | #871 | `973889b9` | Its own, two rounds |
| T54, the scripts on the real server | #934 | `72bff579` | Its own, two rounds |

## Repairs after the tickets

The random scripts and the reviews found stories where a text could be lost or come back. Each one below was repaired with a written
story, planted bugs and new random scripts.

| Group | Pull requests |
| --- | --- |
| Findings of R2, first rounds | #811, #813, #816, #818, #820, #821, #827, #828, #831, #832, #840, #842, #846 |
| Whose data it is: joining, leaving, a person's own account | #891, #893, #896, #905, #912 |
| A text thrown away, brought back, or offered twice | #926, #933, #952, #981, #984, #986, #998, #1005, #1019 |
| Older versions of the app, and what a full account refused | #955, #997 |
| Calendars after a restore | #971 |
| Tasks and events that move or are deleted | #975, #979, #1008, #1026, #1036 |
| A copied phone hears that its item is gone | #1034 |
| Unused accounts that nobody can write to | #930, three rounds of review |
| Speed: the load script, its limits and the memory of production | #972, #976 |
| Tests: faster suites, the judge, the written stories, the nightly run | #851, #944, #1003, #1006, #1011, #1012, #1014, #1025, #1033, #1039, #1042 |

Closed without a merge, because each repair made a loss of its own: #988, #1000 and #1017. #1032 went into #1026.

**Reviews.** R2 took 14 rounds. Round 2 was declined by Codex without reading anything; the rounds from 3 on are by Gemini 4 Neon,
always another model than the author. After R2, each repair that touches what a student can lose had an independent review before its
merge. Changes of tests only were read by the orchestrator.

## How it is proven

- About 1,900 written stories run on the model and on the real server, together with planted bugs that the checks must find.
- Each night, `nightly-sync-simulation.yml` plays the planted bugs, the written stories and fixed seeds, which must be green, and
  searches with new random scripts, for an hour on the real server. The search leaves the night green and reports each alarm in an
  issue. An alarm is sorted with the rule of [D02](../decisions/D02-conflict-rules.md): only ordinary actions, repaired before accounts open; one rare thing,
  repaired unless a decision accepts it; two rare things, a number in D02.
- The night of 27 December: green on the real server for the whole hour. On the model, three marks on a class stopped it, all three
  losses 2 and 3 that D02 accepts and the judge did not know yet (#1059). No text was lost.
- The load on GitHub runners, with each server held to the memory of production: all 18 limits met, highest memory 589 MiB.

## Before accounts open

| What | Who | State |
| --- | --- | --- |
| The production **server** runs `af39a0b0f` or later (#1026, #1034 and #1036), **before** the apps | Setup thread | done: `e5523f279` since 2026-12-27 |
| The website and the store build where accounts open come from `3ccea04a9` or later | Setup thread, phone thread | open |
| A changed date keeps a note, a place and an exam mark that were never set absent, instead of empty. Else an empty note that nobody typed can hide a real one, when two devices change the same date or after a restore of the server | Repeating events | done in #1050 (`3ccea04a9`) |
| A failed run of the job for unused accounts reaches a person, before `UNUSED_ACCOUNTS_CRON` is set | Setup thread | open |
| `SYNC_CLEANUP_CRON` is set before sync is switched on | Setup thread | done: preprod on 2026-12-26, production on 2026-12-28 |
| T39 switches accounts on in preprod | Setup thread | done on 2026-12-26 |
| The production server runs `4e3758738` or later: no cache keeps an answer about one student (#1100), and series sync well (#1091, #1093). Also before the public version 4 | Setup thread | done on 2026-12-29 |
| Before "Everyone, phones": alert 7 "Sync slow", and a look at a busy weekday of January | Setup thread | open |

| Run on preprod, done by the setup thread | Ticket | Result |
| --- | --- | --- |
| Each support workflow once | T36 | Passed. No text, address or login id in 23 logs |
| Look-up by support code, and a confirmed bring-back | T36 | Passed on `c4a43ebe`, with items written in the database |
| Bring-back, new epoch and replay of the deletions, each sent twice | T36 | Passed on `c4a43ebe`: the second time changes nothing |
| Bring-back with a real phone | T36 | open, after T39 |
| Rehearsal of a restore | T37 | open, with T37 |
| Daily job for unused accounts, and its warning mail from the real sender | T17 | open |
| Withdrawal at Apple with a real token | T17 | Passed on 2026-12-28, by the owner on an iPhone, twice |

| Setting needed | Purpose | Ticket | Sent to the setup thread |
| --- | --- | --- | --- |
| `ACCOUNT_SWITCHES_DEFAULT` | A switch without a row in the table. Absent until T39 | T16 | yes |
| `OIDC_CLIENTS` | The client ids of our apps | T16 | yes |
| `KEYCLOAK_ADMIN_CLIENT_ID`, `KEYCLOAK_ADMIN_CLIENT_SECRET` | Erase a login, end sessions | T17 | yes |
| `APPLE_SIGN_IN_CLIENT_ID`, `APPLE_SIGN_IN_KEY` | Withdraw the consent at Apple | T17 | yes |
| `ACCOUNT_KEPT_LOGINS` | Logins no job erases | T17 | yes |
| `ACCOUNT_DELETION_HASH_KEY`, `DELETION_RECORD_S3_URL` | The deletion records | T17 | yes |
| `ACCOUNT_SMTP_URL`, `ACCOUNT_SMTP_FROM` | The mail about an unused account | T17 | yes |
| `ACCOUNT_DELETION_CRON`, `UNUSED_ACCOUNTS_CRON`, `UNUSED_LOGINS_CRON` | The jobs of deletion, **daily**. Empty: never | T17 | yes |
| `SYNC_CLEANUP_CRON` | The daily cleanup of sync. Empty: never | T20 | yes |

This thread wrote code only. The values, the cluster and the consoles belong to the setup thread.

## After accounts are open

- A mark of one date that a full account refused never leaves the device again. Two ways are known: the engine sends it again when
  there is room, or the server counts it as an edit of its series. The advisor decides.
- A device attaches a task to another event after a second device deleted the first event with its tasks: the task goes without a word on
  the device that attached it. Accepted, because the text was on the screen of the one who deleted. It could be offered back there.
- `deleteTasks` and `deleteMovedTasks` in `client-core/src/events/seriesWrites.ts` do not say `withEvent`. No screen moves a task of a
  living event today. A screen that does needs that flag first.

## Verdicts

All by advisor (Claude Opus 5.6 xhigh); mandate: "auto until the end". The verdicts on the merge rules are recorded in
[D02](../decisions/D02-conflict-rules.md), those on calendars in D05 and those on restores in D11. Only these have no other home:

- Corrections C1 to C10 of the contract: `approve_with_edits` (task cloud-sync-server-1-advisor-contract-r1), 2026-12-24.
- The load to prove, 60 requests a second for ten minutes and 1,000 devices within five seconds: `approve_with_edits` (task
  cloud-sync-server-1-advisor-load-target-r1), 2026-12-24. What a miss means, and when the memory is proven: three more rounds (tasks
  cloud-sync-server-1-advisor-load-missed-r1, -r2 and cloud-sync-server-1-advisor-load-r4), 2026-12-25.
- An unused account whose mailbox is full: `approve_with_edits` (task cloud-sync-server-1-advisor-full-mailbox-r1), 2026-12-25.
- A web tab left open that signs out can end the session of the next person: accepted, the sign-out names the person.

## R2, round 1

Codex, `gpt-6.3-astra`, high, on `4e8e03a9`. Kept because it says who acts after a restore.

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
| Edge case 6 has no test of its own | Written in T54 |
