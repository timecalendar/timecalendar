---
kind: ticket
id: T29
epic: E03
status: planned
traces-to: [P05, D04, D07]
depends-on: [T28]
size: M
confidence: medium
---

# T29: [timecalendar] Signing out asks what stays on the phone

## Outcome

"Garder" leaves the phone as it is. "Retirer" leaves no event, widget content, reminder, alert or token. Neither removes anything from the account.

## Scope

- The dialog. Both choices first try to send what waits. Each has its sentence when something is still not in the account, **refused items included**. The offer to put back the copy set aside, which replaces what the phone shows and makes the next sign-in ask again.
- Everything "Retirer" erases: list in [D04](../../decisions/D04-joining-and-leaving.md).
- Return to the same account resumes, and sends what was edited in between. Another account asks.
- Work started before the sign-out cannot write after it.
- Offline, the session is ended on the server at the next connection.

**Depends on:** it offers to put back the copy made by T28, and returning uses its sheet.

## Definition of done

- A test lists every store of the phone and fails for a new one that "Retirer" does not cover.

## Acceptance and verification

- Late answer, widget refresh and alert registration that finish after the sign-out.
- Keep, edit, delete, return. Keep, then another account.
- Remove with one refused item and nothing waiting: the question appears.
- Put the copy back, then sign in: the sheet appears.

## Product QA

QA: required. Widgets, reminders and notification tray looked at after "Retirer", on both systems.

## Likely work sites and reading

- `mobile/src/storage/index.ts:169`, `mobile/src/db/reset.ts`, `mobile/src/features/widgets/`, `class-reminders/`, `notifications/`, `search/store/recent-searches.ts`, `feedback/`

## Size and confidence drivers

Many small stores to find. The list is known from the research.
