---
kind: ticket
id: T45
epic: E04
status: planned
traces-to: [P01, P02, P06, D02, D08]
depends-on: [T44, T15, T27]
size: L
confidence: medium
---

# T45: [timecalendar] The browser shows and changes what the phone has

## Outcome

After sign-in, the calendars, events, tasks, colours and marks of the account appear, and edits travel both ways.

## Scope

- The storage adapter of the package on Dexie and in memory, with the same queue for both.
- One tab sends at a time, the others repaint.
- Calls go through our web server, which adds the access token and refreshes it once per session. Each call names the account of the data on screen. On `OTHER_ACCOUNT` the tab empties itself.
- Forms keep what is typed when data arrives.
- The simple cases of joining: empty browser, or empty account.
- Removing or renaming a calendar while signed in changes the account only, with the same dialog as T31.

**Depends on:** it needs the session (T44), screens for every kind of data (T15), and a format proven by the phone (T27).

## Definition of done

- The simulator passes with the web adapter.
- No edit is sent twice or lost when the sending tab is closed.
- A tab of one student never writes to, nor receives from, the account of the next.

## Acceptance and verification

- The prototype's table of tests, on the real store, in three browsers.
- Playwright with two contexts and one account against the real server.
- Playwright: student one leaves a tab asleep, student two signs in, the tab wakes with an unsent edit.

## Product QA

QA: required. A phone and two tabs on preprod, all six kinds, offline.

## Likely work sites and reading

- `web/src/modules/sync/`, server side of `web/`
- [X03](../../research/X03-web-store-and-parity.md) part 5

## Size and confidence drivers

The core is shared and proven. Tabs, locks and memory mode are specific to the web.
