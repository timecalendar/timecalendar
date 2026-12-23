---
kind: ticket
id: T47
epic: E04
status: planned
traces-to: [P02, P05, P06, D02, D08, D10, D11, D12]
depends-on: [T45, T31, T32, T33]
size: M
confidence: high
---

# T47: [timecalendar] Paused, ended, deleted: the website says it and keeps edits safe

## Outcome

The account page of the website gives the last sync, what waits, sign out of other devices and deletion. Signing out or closing with unsent edits warns first.

## Scope

- States and texts of [screens.md](../../screens.md).
- Warning before closing a tab with unsent edits, only when nothing is stored.
- The warning counts everything that is not in the account, refused items included.
- When the account was deleted, here or elsewhere, the browser removes its copy and says so.
- The text thrown away by a deletion is offered back with [Restaurer], as in T31. An item that is too long says so where it is edited.

**Depends on:** it shows the states of T45, with the texts offered back by T31, the deletion of T32 and the sign-out of other devices of T33.

## Definition of done

- After a deletion nothing of the account stays in the browser, box ticked or not.

## Acceptance and verification

- Story for each state. Playwright: pause during an edit, session ended, deletion from a phone.

## Product QA

QA: required. On a local environment with a signed-in browser: each switch turned, a session ended, a deletion against an edit.

## Likely work sites and reading

- `web/src/modules/account/`

## Size and confidence drivers

Display of known states.
