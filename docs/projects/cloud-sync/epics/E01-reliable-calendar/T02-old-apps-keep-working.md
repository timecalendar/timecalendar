---
kind: ticket
id: T02
epic: E01
status: planned
traces-to: [P06, P08, D11]
depends-on: []
size: M
confidence: medium
---

# T02: [timecalendar] Installed versions keep working when the server changes

## Outcome

A server change that would break the Flutter app or v4.0 fails in CI.

## Scope

- Record real requests and answers of the Flutter app and v4.0 for every route they use, without personal data, and replay them against the current server.
- Compare the OpenAPI document with the last released one. A removed route or field, or a new required input, fails.
- Give the web client the check the phone client has: generate again and fail on a difference.
- Write in `server/README.md` how to add the recordings of a new version.

## Definition of done

- Removing one field used by v4.0 makes CI fail with the name of the field.

## Acceptance and verification

- Three deliberate breaks shown in the pull request, each caught.
- CI time grows by less than one minute.

## Product QA

QA: none. Tests only.

## Likely work sites and reading

- `.github/workflows/ci-build-deploy.yml:622`, `ci-mobile.yml`
- `openapi/javascript`, `app/` for the requests of the Flutter app
- [R11](../../research/R11-testing-rollout.md) section 3.5

## Size and confidence drivers

The tool for comparing two OpenAPI documents is not chosen. Look at `oasdiff` first.
