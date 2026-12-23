---
kind: ticket
id: T32
epic: E03
status: planned
traces-to: [P05, P09, D07, D10]
depends-on: [T17, T29]
size: M
confidence: medium
---

# T32: [timecalendar] Delete the account from the phone

## Outcome

From the account screen, one confirmation deletes the account. The phone keeps its data. The other phones and tablets keep theirs and say that the account is gone.

## Scope

- The screens of [screens.md](../../screens.md), with the step "Confirmez avec Apple" for accounts that use Apple, and the way to go on without it.
- What the other phones show, at once or months later: signed out, data kept, the reason.
- After the deletion the student can still remove the data of this phone, with the action of T29.
- Works when sync is paused.

**Depends on:** it calls the route of T17 and ends with the question of T29.

## Definition of done

- No more than two taps after "Supprimer mon compte", Apple aside.

## Acceptance and verification

- With and without Apple's stand-in, Apple refused, Apple answering for another person, no network, second phone offline then back after its session ended.

## Product QA

QA: required. On preprod with two devices, with an email account made for this test, whose mail is read in the platform's Mailpit. Never with `PREPROD_STUDENT_1` to `PREPROD_STUDENT_3`: a deletion also erases the login.

## Likely work sites and reading

- [D10](../../decisions/D10-privacy-deletion-retention.md), [R05](../../research/R05-auth.md) section 9

## Size and confidence drivers

The server does the work. The return from the browser for Apple is the unknown.
