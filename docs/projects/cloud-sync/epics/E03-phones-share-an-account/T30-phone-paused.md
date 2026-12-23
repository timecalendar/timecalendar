---
kind: ticket
id: T30
epic: E03
status: planned
traces-to: [P06, D11, D12]
depends-on: [T27]
size: M
confidence: high
---

# T30: [timecalendar] When sync stops, the student understands why

## Outcome

When the session has ended or the app is too old, Home and the account screen say so, with the date and what happens to the edits. A problem on our side shows on the account screen only.

## Scope

- States and texts of [screens.md](../../screens.md): session ended, app too old, paused by us, no network, items refused.
- One tap to sign in again. The same account resumes without a question.
- An item that cannot be synced says why, where it is edited.

**Depends on:** it shows the states of the runner of T27.

## Definition of done

- No state covers the screen, sends a notification or uses a pop-up.

## Acceptance and verification

- Each state in a story and in a test of the runner.
- Screen reader on the line of Home.

## Product QA

QA: required. On a local environment with a signed-in phone: each switch turned in its database, and a session ended at the local login server.

## Likely work sites and reading

- `mobile/src/features/home/`, the line of the last update
- [screens.md](../../screens.md), everyday states and session ended

## Size and confidence drivers

Display of states that already exist.
