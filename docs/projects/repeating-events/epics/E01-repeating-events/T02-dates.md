---
kind: ticket
id: T02
epic: E01
status: planned
traces-to: [P01, D01, D03]
depends-on: []
size: M
confidence: high
---

# T02: The dates of a rule, the same everywhere

## Outcome

Given events, marks and a range, one function gives every date to show, and another the next one. The phone and the website cannot disagree.

## Scope

- `datesBetween` and `nextDate` in `client-core/src/events/`: the rule, the hidden days, the changed dates, the parts of a cut series.
- The end typed as a number of times, turned into a day, with its limit.
- The types `Repeat` and `DateOf` of [design.md](../../design.md#data-and-contracts), which the contract of T01 imports.
- The parts of the summary of a rule (which sentence, which numbers, which days), which each app translates.
- `examples/repeats.json`, the seeded comparison with `rrule`, and the command that measures.

## Definition of done

- The cases of [design.md](../../design.md#failure-handling-and-observability) are in the examples: 31st, 29 February, 29 March and 25 October 2026, a night, another zone.
- No clock and no storage in the module: the purity test covers it. The time zone conversion is one more file of `client-core`, on `Intl.DateTimeFormat`, run on Node, and in the tests of both apps. A phone of each system runs it in T04, a real browser in T07.
- `rrule` is installed for the tests only, and enters the exact list of `client-core/test/purity.test.ts`.

## Acceptance and verification

- 2,000 rules from a fixed seed give the dates of `rrule`.
- A weekly event from 02:45 to 03:15 on 29 March 2026 lasts 30 minutes and never ends before it starts.
- "Every 99 years, 20 times" is refused, never cut short.
- Two parts that start on 15 and 22 October show each date once.
- 60 series of ten years over six weeks: under 5 ms, written in the pull request.

## Product QA

QA: deferred-to-epic E01. No app calls it yet. J1 and J7 exercise it.

## Likely work sites and reading

- `client-core/src/events/`, `client-core/examples/`, `client-core/test/`
- [D01](../../decisions/D01-one-event-with-a-rule.md) and the reading rules of [D03](../../decisions/D03-this-following-all.md)

## Size and confidence drivers

Pure functions with known answers.
