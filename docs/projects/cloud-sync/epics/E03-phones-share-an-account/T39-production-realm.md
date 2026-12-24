---
kind: ticket
id: T39
epic: E03
status: planned
traces-to: [P04, P09, D07, D11]
depends-on: [T16, T22, T25, T34]
size: M
confidence: medium
---

# T39: [keycloak, platform] Joining the login: real Google and Apple on preprod, production ready and switched off

## Outcome

On preprod, the phone and the website sign in with real Google and Apple accounts on pages that carry the name of TimeCalendar. Production has every setting it needs. No student can start an account there, and no screen offers sign-in.

## Scope

- The theme of T22 joins the shared login image, by digest. The version of the server does not change. Then the theme name in the realm.
- The settings of the phone, the website and the server on preprod. Then the switches of preprod are turned on. This is the first time anybody sees accounts outside a local environment, so it comes after the reviews R2 and R7 of the [roadmap](../../roadmap.md#reviews), with their findings fixed.
- The realm `timecalendarproduction` gets the theme and every change made on preprod since.
- Production values of the server and the website, with sync, sign-in and new accounts off.

**Depends on:** the pages (T22), the two clients (T25, T34) and the server (T16). It is the only ticket that waits for the setup of the [roadmap](../../roadmap.md): realms, login address, Apple and Google credentials.

## Definition of done

- The sign-in pages of the other products are unchanged.
- The difference between the two realms is a short list of values.

## Acceptance and verification

- Public pages of every realm before and after, as listed in the upgrade runbook.
- Plans linked in the pull requests, and the applies added after the merges.
- On preprod: the login page answers, and an email account signs in from a preview build and from the website.
- In production: the login page answers, and `GET /v1/client-configuration` says that sign-in is not offered.

## Product QA

QA: required. On preprod with a preview build and the website: email sign-up and sign-in by an agent, Google and Apple with the owner.

## Likely work sites and reading

- `lyrolab/keycloak`, `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/lyrolab-keycloak/values.yaml`
- `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`, `platform/terraform/envs/keycloak-lyrolab/`
- `platform/kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-production/values.yaml`
- [R11](../../research/R11-testing-rollout.md) section 4.3

## Size and confidence drivers

Small pull requests in three repositories, one after the other. Merging applies them, so each plan is read with care.
