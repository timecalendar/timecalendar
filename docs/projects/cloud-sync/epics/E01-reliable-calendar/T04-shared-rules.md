---
kind: ticket
id: T04
epic: E01
status: planned
traces-to: [P07, P08, D09]
depends-on: []
size: M
confidence: high
---

# T04: [timecalendar] Phone and website recognise the same exams and the same subjects

## Outcome

"Jury", "khôlle", "devoir" and "concours" are exams on the website as on the phone, and both apps compare subject names in the same way.

## Scope

- New workspace package `client-core/` with subject keys, text cleaning, exam detection and limits, moved from the phone. Both apps use it and their copies are deleted.
- A test fails when the package gains React, a storage library, a schema library, or a regular expression with Unicode classes.
- One table of examples runs in the package and in both apps.
- Every workflow that builds the website or the phone watches the folder, `mobile-ota.yaml` included.

## Definition of done

- No second copy of these rules remains in `web/` or `mobile/`.
- A change in `client-core/` starts the checks of both apps and the update workflow.

## Acceptance and verification

- Tests of the three packages.
- A dry run of the update workflow for a commit that touches only `client-core/`.
- The image of the website builds.

## Product QA

QA: required. On preprod, a calendar with the four words above shows the same exams on both.

## Likely work sites and reading

- `mobile/src/features/subject-customization/data/normalize.ts`, `mobile/src/features/calendar/data/exam-detection.ts`, `exam-overrides.ts`
- `web/src/modules/calendar/business/examDetection.ts`, `subjectOverrides.ts`
- `pnpm-workspace.yaml`, `web/vite.config.ts:38`, `web/Dockerfile`, `.github/workflows/`
- [X03](../../research/X03-web-store-and-parity.md) section 3.5, the list of files

## Size and confidence drivers

Known files and a sibling project with the same package. The workflows are the part easy to miss.
