---
kind: ticket
id: T06
epic: E01
status: planned
traces-to: [P08, D06]
depends-on: []
size: M
confidence: medium
---

# T06: [timecalendar] A correction in how we read files cannot detach a student's edits

## Outcome

A server change that would alter the title, times, place or id of existing classes fails in CI until it comes with a plan.

## Scope

- Fixtures from real files of ADE, Hyperplanning, CELCAT and one generic source, without names of people, with their expected classes.
- The test compares title, start, end, place and id, and prints the classes that changed.
- A short page says what to do when the change is wanted: accept both forms for a time, or convert stored copies.

## Definition of done

- Changing how one title is cleaned makes the test fail and lists the classes.

## Acceptance and verification

- One deliberate change per system shown in the pull request.
- The fixtures contain no name, address or key: checked by a second reader and by a search.

## Product QA

QA: none. Tests and documentation only.

## Likely work sites and reading

- `server/src/modules/fetch/parsers/parse-ical.ts`, `parsers/__tests__/`, `fetch/schools/`, `fetch/strategies/`
- [R10](../../research/R10-gap-hunt.md) case X1, [X02](../../research/X02-event-identity.md) section 4.1

## Size and confidence drivers

Simple test. Preparing real files without personal data takes the time.
