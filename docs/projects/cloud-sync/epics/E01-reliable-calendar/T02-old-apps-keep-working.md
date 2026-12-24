---
kind: ticket
id: T02
epic: E01
status: planned
traces-to: [P06, P08, D06, D11]
depends-on: []
size: L
confidence: medium
---

# T02: [timecalendar] Installed versions and saved edits survive a change of the server

## Outcome

A server change that would break the Flutter app or the new phone app, or that would detach a student's edits from their classes, fails
in CI.

## Scope

*Installed versions*

- Record real requests and answers of the Flutter app and of the current phone app for every route they use, without personal data, and replay them against the current server.
- Compare the OpenAPI document with the last released one. A removed route or field, or a new required input, fails.
- Give the web client the check the phone client has: generate again and fail on a difference.
- Write in `server/README.md` how to add the recordings of a new version.

*How we read school files*

- Fixtures from real files of ADE, Hyperplanning, CELCAT and one generic source, without names of people, with their expected classes.
- The test compares title, start, end, place and id, and prints the classes that changed.
- A short page says what to do when the change is wanted: accept both forms for a time, or convert stored copies.

## Definition of done

- Removing one field used by the phone app makes CI fail with the name of the field.
- Changing how one title is cleaned makes CI fail and lists the classes.

## Acceptance and verification

- Three deliberate breaks of the routes and one change per school system, shown in the pull request, each caught.
- CI time grows by less than one minute.
- The fixtures contain no name, address or key: checked by a second reader and by a search.

## Product QA

QA: none. Tests and documentation only.

## Likely work sites and reading

- `.github/workflows/ci-build-deploy.yml`, `ci-mobile.yml`, `openapi/javascript`, `app/` for the requests of the Flutter app
- `server/src/modules/fetch/parsers/parse-ical.ts`, `parsers/__tests__/`, `fetch/schools/`, `fetch/strategies/`
- [R11](../../research/R11-testing-rollout.md) section 3.5, [R10](../../research/R10-gap-hunt.md) case X1, [X02](../../research/X02-event-identity.md) section 4.1

## Size and confidence drivers

The tool for comparing two OpenAPI documents is not chosen. Look at `oasdiff` first. Preparing real files without personal
data takes the time.
