---
kind: ticket
id: T41
epic: E03
status: planned
traces-to: [P09, D04, D10]
depends-on: [T17, T20]
size: M
confidence: high
---

# T41: [timecalendar] An account unused for two years is deleted, after a warning

## Outcome

After 23 months without use the student receives one email. After 24 months the account is deleted. A sign-in that never became an account is erased from the login service after 30 days.

## Scope

- Monthly job, one email in French and English, the deletion that already exists.
- The address is read from the login service at that moment and never stored or logged. The mail leaves from the sender registered with Apple, through a mail secret of its own.
- The date moves at each sync and each sign-in.
- A daily job erases logins older than 30 days that have no account, as [D04](../../decisions/D04-joining-and-leaving.md) says. Just before each erasure it checks again that there is no account and no deletion in progress. It has a limit per run and counts before it erases.
- Both jobs leave out the logins listed in one setting, for the account of the store reviewers.

**Depends on:** it calls the deletion of T17 from the date of last use written by T20.

## Definition of done

- Opening the app after the email is enough to keep the account.

## Acceptance and verification

- Tests at 22, 23 and 24 months, email failing, login service unavailable, return in the last month.
- Login of 29, 30 and 31 days, an account started between the count and the erasure, a login of the list.

## Product QA

QA: none. The first case cannot happen before 2029. Tests with a false clock prove it.

## Likely work sites and reading

- `server/src/modules/data-retention/`, `server/src/modules/mailer/`

## Size and confidence drivers

Two existing pieces put together.
