---
kind: ticket
id: T46
epic: E04
status: planned
traces-to: [P02, P05, D04]
depends-on: [T45, T28]
size: M
confidence: high
---

# T46: [timecalendar] A browser with data joins an account with data

## Outcome

With the box ticked, the browser asks the same question as the phone, with names and counts, and can put its copy back after sign-out.

## Scope

- The sheet, its variants and the list of differences.
- Copy of the browser's data for 30 days. It can be put back before sign-out erases the rest.
- With the box unticked nothing is offered: the browser's data stays aside.

**Depends on:** it repeats on the website the sheet of T28 over the adapter of T45.

## Definition of done

- [Annuler] changes nothing in the browser or in the account.

## Acceptance and verification

- Cases 1 to 15 of [edge-cases.md](../../edge-cases.md) that apply to the web, on the real store.

## Product QA

QA: required. On preprod, a browser with the same timetable as the phone, then with another one.

## Likely work sites and reading

- `design/` for the sheet
- [D04](../../decisions/D04-joining-and-leaving.md)

## Size and confidence drivers

The rules are shared. Only the screens are new.
