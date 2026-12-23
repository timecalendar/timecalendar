---
kind: ticket
id: T23
epic: E03
status: planned
traces-to: [P04, D07]
depends-on: [T22]
size: S
confidence: medium
---

# T23: [keycloak, platform] The shared login server offers the TimeCalendar pages

## Outcome

The preprod realm of TimeCalendar shows its own pages. The other products see no change.

## Scope

- Add the theme to the shared image, by digest. The version of the server does not change.
- New image tag in the platform repository, then the theme name in the realm.

**Depends on:** it includes the package of T22.

## Definition of done

- The sign-in pages of the other products are unchanged.

## Acceptance and verification

- Public pages of every realm before and after, as listed in the upgrade runbook.
- The realm plan shows one change.

## Product QA

QA: deferred-to-epic E03. The preprod realm has no public link to it.

## Likely work sites and reading

- `lyrolab/keycloak`, `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/lyrolab-keycloak/values.yaml`
- `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`
- `platform/terraform/envs/keycloak-lyrolab/`

## Size and confidence drivers

Two small pull requests, one after the other. A theme alone rolls out without interruption.
