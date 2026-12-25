---
kind: ticket
id: T57
epic: E04
status: planned
traces-to: [P01, P02, P04, P05, P06, P09, D02, D04, D08]
depends-on: [T12, T13, T14, T34, T44, T45, T48, T54, T17]
size: L
confidence: medium
---

# T57: [timecalendar] Joining the website: the browser shows and changes what the account has

## Outcome

After sign-in on the website, the calendars, events, tasks, colours and marks of the account appear, and edits travel both ways. A browser with data joins an account with data. After sign-out or deletion nothing stays.

## Scope

- The session of T34, the storage of T45, the engine of T19 and the real server take the place of the stand-ins behind the screens of T44.
- Empty browser, empty account, and both full, with the comparison of T42.
- Signing out names the person of the page (the route of T34), so a stale tab cannot end the session of the next one.
- The deletion page and the menu call the routes of T17.
- The findings of the review of the group.
- After a failure, the browser waits for the time the engine gives, with its random part.
- Starts after the repair of the third review of #789 is merged.

## Definition of done

- No edit is counted twice or lost when the sending tab is closed.
- A tab of one student never writes to, nor receives from, the account of the next.
- After a deletion nothing of the account stays in the browser, box ticked or not.
- [Annuler] changes nothing in the browser or in the account.
- Every stand-in is gone from the shipped website.
- The browser sends right after joining, without waiting for an edit or a return to the page.

## Acceptance and verification

- The simulator runs with the storage of the website.
- Playwright in three browsers, with two contexts and one account against the real server: all five kinds, both choices of the box, tabs restored, 12 hours passed, sign-out in another tab.
- Student one leaves a tab asleep, student two signs in, the tab wakes with an unsent edit.
- Cases 1 to 15 of [edge-cases.md](../../edge-cases.md) that apply to the web.
- Pause during an edit, session ended, deletion from another device.
- The same change sent twice to the real server counts once. After 12 hours, a page with the box unticked is empty, also offline.

## Product QA

QA: required. On a local environment: two tabs and a second browser, all five kinds, offline, each switch turned, a deletion against an edit. With a phone on the same account once T55 is merged.

## Likely work sites and reading

- `web/src/modules/sync/`, `account/`, server side of `web/`
- [X03](../../research/X03-web-store-and-parity.md) part 5

## Size and confidence drivers

Every part of the website meets here. It does not wait for the phone: the engine, the comparison and the server arrive proven
together by T54.
