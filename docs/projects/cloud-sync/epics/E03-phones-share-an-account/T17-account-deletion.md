---
kind: ticket
id: T17
epic: E03
status: planned
traces-to: [P05, P09, D07, D10]
depends-on: [T16]
size: L
confidence: medium
---

# T17: [timecalendar] Deleting an account leaves nothing behind

## Outcome

After a deletion the database holds no account, address or text of the student, the login no longer exists, and nothing can bring the account back.

## Scope

- `DELETE /v1/account` in the order of [D10](../../decisions/D10-privacy-deletion-retention.md): Apple withdrawal with a time limit, one transaction that really deletes the row of the account, the deletion record, the answer, then a repeated job.
- The second sign-in with Apple travels beside the session. When the two are not the same person, `409` and nothing is deleted.
- Table `closed_account`. It answers `410 ACCOUNT_DELETED`, prevents a new start with an older token, loses issuer and subject after a day, and its rows after 400 days.
- `GET /v1/closed-accounts/{id}`, public, yes or no, with a request limit.
- Deletion record in the backup bucket, written before the answer: keyed hash, id and date. After 5 seconds without success the job takes over. A command replays the records on a restored database.
- Metric: age of the oldest unfinished deletion.

**Depends on:** it deletes what T16 creates, and extends its two generated tests.

## Definition of done

- With the login server or Apple unavailable, the student's content is gone at once and the rest finishes by itself.

## Acceptance and verification

- Tests: each step failing then succeeding, two deletions at once, start again after it, start again while the job is stuck, Apple token of another person, backup bucket unavailable.
- After a day, no table links the random id to a person.
- A search of the whole database for marked text after a deletion.

## Product QA

QA: deferred-to-epic E03. No screen offers it until T32.

## Likely work sites and reading

- `server/src/modules/account/`, `server/src/modules/storage/`
- [R05](../../research/R05-auth.md) sections 9.3 and 9.4, [X04](../../research/X04-keycloak-spike.md) section 3.7

## Size and confidence drivers

Several systems. The Apple part is tested with a stand-in here. The real one is proven in the setup.
