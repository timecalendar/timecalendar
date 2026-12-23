---
kind: ticket
id: T39
epic: E03
status: planned
traces-to: [P04, P09, D07, D11]
depends-on: [T23, T34, T21]
size: M
confidence: medium
---

# T39: [platform] Production is ready, and switched off

## Outcome

Production shows the TimeCalendar sign-in pages and has every setting it needs. No student can start an account, and no screen offers sign-in.

## Scope

- The realm `timecalendarproduction`, which exists already, gets the theme and every change made on preprod since.
- Server and website values, with sync, sign-in and new accounts off.

**Depends on:** it repeats for production what preprod runs with T23, T34 and T21.

## Definition of done

- The difference between the two realms is a short list of values.

## Acceptance and verification

- Plan linked in the pull request, and the apply added after the merge.
- The login page answers. `GET /v1/client-configuration` says that sign-in is not offered.

## Product QA

QA: none. Nothing is offered. The opening is described in the roadmap, after delivery.

## Likely work sites and reading

- `platform/terraform/envs/keycloak-lyrolab/`, `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-production/values.yaml`
- [R11](../../research/R11-testing-rollout.md) section 4.3

## Size and confidence drivers

A copy of preprod. Merging applies it, so the plan is read with care.
