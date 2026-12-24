---
kind: ticket
id: T58
epic: E01
status: planned
traces-to: [P08, D06, D09]
depends-on: [T04, T08]
size: M
confidence: high
---

# T58: [timecalendar] The phone uses the shared rules

## Outcome

The phone and the website read the same code for exams, subject names, limits and finding a class again. No second copy
remains.

## Scope

- The phone uses `client-core/`, and its copies are deleted in `normalize.ts`, `exam-detection.ts` and `exam-overrides.ts`.
- `ci-mobile.yml`, `ci-mobile-e2e.yml` and `mobile-ota.yaml` watch `client-core/`, with a dry run of the update workflow for a
  commit that touches only that folder.
- The tables of examples of T04 and T08 run in the phone's own tests.

## Definition of done

- A student sees no difference on the phone.
- A change in `client-core/` starts the checks of the phone.

## Acceptance and verification

- The two tables in the phone's tests.
- Finding 500 edits over 5,000 classes takes less than 20 ms on the reference phone, or on the emulator with the ratio
  between the two written down.
- A release build of Android contains the package.

## Product QA

QA: required. On an emulator, a calendar with "jury", "khôlle", "devoir surveillé" and "concours blanc" shows the same exams
as before and as the website.

## Likely work sites and reading

- `mobile/src/features/subject-customization/data/normalize.ts`, `mobile/src/features/calendar/data/exam-detection.ts`,
  `exam-overrides.ts`, `mobile/metro.config.js`
- [X03](../../research/X03-web-store-and-parity.md) section 3.5

## Size and confidence drivers

A sibling project shares a package in the same way. The workflows are the part easy to miss.
