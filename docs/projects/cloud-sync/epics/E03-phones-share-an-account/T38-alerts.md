---
kind: ticket
id: T38
epic: E03
status: planned
traces-to: [P06, P09, D11]
depends-on: [T20, T17, T37]
size: S
confidence: high
---

# T38: [platform] We know before the students when sync is broken

## Outcome

The six alerts of [design.md](../../design.md) reach the operator, and one page shows the state of sync.

## Scope

- Alerts, dashboard and a probe of the login page, as code.
- A pause on purpose raises nothing.

**Depends on:** the alerts read the metrics of these three tickets.

## Definition of done

- Each alert has a sentence that says what to do.

## Acceptance and verification

- Tests of the rules with sample series, or the checks the repository already runs.
- A test checks that every metric named by a rule or by the dashboard is one the server publishes.

## Product QA

QA: none. No student sees it.

## Likely work sites and reading

- `platform/terraform/envs/observability/timecalendar.tf`, `<sister-app>.tf:95` as a model, `vmagent/values.yaml`
- [R11](../../research/R11-testing-rollout.md) sections 8.2 and 8.3

## Size and confidence drivers

Same shape as another product.
