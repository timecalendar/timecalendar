---
kind: ticket
id: T44
epic: E04
status: in-progress
traces-to: [P02, P03, P04, P05, P06, D02, D04, D07, D08, D10, D11, D12]
depends-on: [T50, T11]
size: L
confidence: medium
---

# T44: [timecalendar] Every account screen of the website

## Outcome

From the menu of the calendar, a student signs in, joins the data of the browser, sees the state of sync, signs out and deletes the account, with the same words as on the phone.

## Scope

*Sign in*

- Menu item, line on the empty calendar, page before sign-in with "Rester connecté sur cet ordinateur" unticked, account state in the menu. Texts from [screens.md](../../screens.md).
- The entry appears only when the website's value of the sign-in switch is on. It stays off in production until the last stage of the roadmap.
- A test holds the list of places allowed to mention the account on the website.

*Joining*

- With the box ticked, the same question as on the phone, with names and counts, its variants and the list of differences. With the box unticked nothing is offered: the browser's data stays aside.

*States and leaving*

- The states of [screens.md](../../screens.md): last sync, what waits, paused, session ended, deleted, items refused, too long.
- Sign out, with the warning that counts everything that is not in the account, refused items included, and the sentence that Google or Apple may still be signed in. Sign out the other devices. Delete the account.
- Warning before closing a tab with unsent edits, only when nothing is stored.
- The text thrown away by a deletion, saved by T45, is offered back with [Restaurer], as on the phone. Removing or renaming a calendar while signed in uses the same dialog.

**Depends on:** the states and the stand-in of T50, and the store and menu of T11. T57 connects the session of T34 and the sync of T45.

## Definition of done

- Every state has a story, in both languages and both themes, that passes the accessibility checks.
- With the switch off, the website shows no difference.

## Acceptance and verification

- Interaction tests of each dialog with the stand-in, with the keyboard, at 390 pixels.

## Product QA

QA: deferred-to-epic E04. Nothing is offered before T57.

## Likely work sites and reading

- `web/src/modules/account/` (new), `design/` for the sheet
- `web/src/modules/calendar/components/CalendarSidebar/`, `WelcomeEmptyState/`
- [D04](../../decisions/D04-joining-and-leaving.md), [D08](../../decisions/D08-web-session-and-storage.md)

## Size and confidence drivers

Many states, all written. No data moves here.
