---
kind: ticket
id: T29
epic: E03
status: planned
traces-to: [P05, P09, D04, D07, D10]
depends-on: [T50, T52]
size: L
confidence: medium
---

# T29: [timecalendar] Leaving: sign out, sign out the others, delete the account

## Outcome

"Garder" leaves the phone as it is. "Retirer" leaves no event, widget content, reminder, alert or token. Neither removes anything from the account. One confirmation deletes the account, and the phone keeps its data. After losing a phone, one button ends every other session.

## Scope

*Sign out*

- The dialog. Both choices first try to send what waits. Each has its sentence when something is still not in the account, **refused items included**. The offer to put back the copy set aside, which replaces what the phone shows and makes the next sign-in ask again.
- Everything "Retirer" erases: list in [D04](../../decisions/D04-joining-and-leaving.md).
- Work started before the sign-out cannot write after it. Offline, the session is ended on the server at the next connection.

*Delete the account*

- The screens of [screens.md](../../screens.md), with the step "Confirmez avec Apple" for accounts that use Apple, and the way to go on without it.
- What the other phones show, at once or months later: signed out, data kept, the reason.
- After the deletion the student can still remove the data of this phone. Works when sync is paused.

*Other devices*

- The button and its confirmation, which says that data already on a lost phone stays on it.

**Depends on:** the types and the stand-in of T50, the copy set aside of T52. The routes of T17 are replaced by stand-ins until T56.

## Definition of done

- A test lists every store of the phone and fails for a new one that "Retirer" does not cover.
- No more than two taps after "Supprimer mon compte", Apple aside.

## Acceptance and verification

- Late answer, widget refresh and alert registration that finish after the sign-out.
- Remove with one refused item and nothing waiting: the question appears.
- Apple refused, Apple answering for another person, no network.
- Every screen in a story, in both languages, with a screen reader.

## Product QA

QA: deferred-to-epic E03. Only a signed-in phone shows it. T56 looks at widgets, reminders and the notification tray after "Retirer", on both systems.

## Likely work sites and reading

- `mobile/src/storage/index.ts:169`, `mobile/src/db/reset.ts`, `mobile/src/features/widgets/`, `class-reminders/`, `notifications/`, `search/store/recent-searches.ts`, `feedback/`
- [D10](../../decisions/D10-privacy-deletion-retention.md), [R05](../../research/R05-auth.md) section 9

## Size and confidence drivers

Many small stores to find. The list is known from the research. The return from the browser for Apple is the unknown.
