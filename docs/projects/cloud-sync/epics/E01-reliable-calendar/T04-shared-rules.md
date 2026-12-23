---
kind: ticket
id: T04
epic: E01
status: in-progress
traces-to: [P07, P08, D09]
depends-on: []
size: M
confidence: high
---

# T04: [timecalendar] Phone and website recognise the same exams and the same subjects

## Outcome

"Jury", "khôlle", "devoir surveillé" and "concours blanc" are exams on the website as on the phone, and both apps compare subject names in the same way.

## Scope

- New workspace package `client-core/` with subject keys, text cleaning, exam detection and limits, written from the phone's rules. The website uses it and its copy is deleted. The phone keeps its own copy until version 4 is out.
- A test fails when the package gains React, a storage library, a schema library, or a regular expression with Unicode classes.
- One table of examples runs in the package, on the website, and against the phone's files, read from `client-core/`.
- Every workflow that builds the website watches the folder. The table also runs when the phone's rules change.

## Definition of done

- No second copy of these rules remains in `web/`, and a difference with the phone's copy fails a test.
- A change in `client-core/` starts the checks of the website and builds its image.

## Acceptance and verification

- Tests of the package and of the website.
- The image of the website builds.

## Remaining step: the phone

Waits for the owner to say that version 4 is out. The ticket is complete only after it.

- The phone uses the package and its copy is deleted, in `normalize.ts`, `exam-detection.ts` and `exam-overrides.ts`.
- `ci-mobile.yml`, `ci-mobile-e2e.yml` and `mobile-ota.yaml` watch `client-core/`, with a dry run of the update workflow for
  a commit that touches only that folder.
- The table of examples runs in the phone's own tests.

## Product QA

QA: required. On preprod, a calendar with the four words above shows the same exams on both.

## Likely work sites and reading

- `mobile/src/features/subject-customization/data/normalize.ts`, `mobile/src/features/calendar/data/exam-detection.ts`, `exam-overrides.ts`
- `web/src/modules/calendar/business/examDetection.ts`, `subjectOverrides.ts`
- `pnpm-workspace.yaml`, `web/vite.config.ts:38`, `web/Dockerfile`, `.github/workflows/`
- [X03](../../research/X03-web-store-and-parity.md) section 3.5, the list of files

## Size and confidence drivers

Known files and a sibling project with the same package. The workflows are the part easy to miss.
