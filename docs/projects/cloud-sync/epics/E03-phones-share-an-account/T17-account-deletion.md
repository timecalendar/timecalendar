---
kind: ticket
id: T17
epic: E03
status: planned
traces-to: [P05, P09, D04, D07, D10]
depends-on: [T51, T53]
size: L
confidence: medium
---

# T17: [timecalendar] Deleting an account leaves nothing behind

## Outcome

After a deletion the database holds no account, address or text of the student, the login no longer exists, and nothing can
bring the account back. An account unused for two years goes the same way, after a warning. A student can also end the
sessions of their other devices.

## Scope

*Deletion*

- `DELETE /v1/account` in the order of [D10](../../decisions/D10-privacy-deletion-retention.md): Apple withdrawal with a time limit, one transaction that really deletes the row of the account, the deletion record, the answer, then a repeated job.
- The second sign-in with Apple travels beside the session. Its token passes every check of T16, and it is the one used to read the Apple token. When the two are not the same person, `409` and nothing is deleted.
- `closed_account` answers `410 ACCOUNT_DELETED`, prevents a new start with an older token, loses issuer and subject after a day, and its rows after 400 days.
- `GET /v1/closed-accounts/{id}`, public, yes or no, with a request limit.
- Deletion record in the deletions bucket, which has its own key and holds no backup, written before the answer: keyed hash, id and date. After 5 seconds without success the job takes over. A command replays the records on a restored database.
- Metric: age of the oldest unfinished deletion.

*Unused accounts*

- Monthly job: one email in French and English after 23 months without use, the deletion above after 24. The address is read from the login service at that moment and never stored or logged. The mail leaves from the sender registered with Apple, through a mail secret of its own.
- Daily job: logins older than 30 days that have no account are erased, as [D04](../../decisions/D04-joining-and-leaving.md) says. Just before each erasure it checks again that there is no account and no deletion in progress. It has a limit per run and counts before it erases.
- Both jobs leave out the logins listed in one setting, for the account of the store reviewers.

*Other devices*

- `POST /v1/account/sign-out-others`: lists the offline sessions of the student at the login service and ends each one, except the session named in the token of the request. The others stop within five minutes, browsers included.

**Depends on:** the tables and routes of T51 and the login server of T53. It starts next to T16 with the test tokens of T51.

## Definition of done

- With the login server or Apple unavailable, the student's content is gone at once and the rest finishes by itself.
- Opening the app after the warning email is enough to keep the account.

## Acceptance and verification

- Each step failing then succeeding, two deletions at once, start again after it, start again while the job is stuck, Apple token of another person, deletions bucket unavailable.
- After a day, no table links the random id to a person. A search of the whole database for marked text after a deletion.
- With a false clock: 22, 23 and 24 months, email failing, login service unavailable, return in the last month. Login of 29, 30 and 31 days, an account started between the count and the erasure, a login of the list.
- Three sessions on the local login server, two phones and a browser: two end, the caller renews its token.

## Product QA

QA: deferred-to-epic E03. No screen offers it until T56.

## Likely work sites and reading

- `server/src/modules/account/`, `storage/`, `data-retention/`, `mailer/`
- [R05](../../research/R05-auth.md) sections 9.3 and 9.4, [X04](../../research/X04-keycloak-spike.md) sections 3.3 and 3.7

## Size and confidence drivers

Several systems. The Apple part is tested with a stand-in here, the real one in the setup. Ending sessions one by one is
documented (`DELETE /admin/realms/{realm}/sessions/{id}?isOffline=true`) and was not tried. If it fails, all sessions end, this
device signs in again, and the text says it.
