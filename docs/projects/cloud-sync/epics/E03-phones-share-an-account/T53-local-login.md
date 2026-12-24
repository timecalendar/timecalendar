---
kind: ticket
id: T53
epic: E03
status: planned
traces-to: [P04, D07]
depends-on: []
size: M
confidence: medium
---

# T53: [timecalendar] A login server for local work

## Outcome

`pnpm worker up` starts a login server where a student signs in with an email, with a stand-in for Google or with a
stand-in for Apple. The phone, the website and the server are written and tested against it, without any real credential.

## Scope

- Keycloak in the version of the shared server, one realm with French and English, the phone client and the web client with
  the settings of [D07](../../decisions/D07-identity.md), three students, stand-ins for Google and Apple, and a mailbox that
  shows the emails.
- Several checkouts share it at the same time, each with its own address of return.
- Settings that are not secret, for each environment: `OIDC_ISSUER`, `OIDC_AUDIENCE` and `KEYCLOAK_ADMIN_URL` for the server, issuer and
  client id for the phone and the website.
- A small script that gives a test the tokens of a student, with short session lengths when asked.
- An Android emulator and an iPhone simulator can reach it. The steps are written down.

## Definition of done

- A clean clone signs in as `alice` with the three methods, following `server/README.md`.
- The app and the website behave as before when it is stopped.

## Acceptance and verification

- The scripts `04-linking.mjs`, `04b-idp-link.mjs` and `04c-attacker.mjs` of X04 pass on it: registering somebody's address
  first gives no access to their account, and two methods with one address are never linked before the first is proven.
- Whether the lock after wrong passwords also blocks a renewal (case 28 of [edge-cases.md](../../edge-cases.md)), with the
  answer in the pull request.

## Product QA

QA: none. A tool for the team.

## Likely work sites and reading

- `server/docker-compose.worker.yml`, `worker.config.mjs`, `.claude/rules/worker-env.md`
- [X04](../../research/X04-keycloak-spike.md) sections 3.9 and 5, [R11](../../research/R11-testing-rollout.md) section 4.1

## Size and confidence drivers

New here, copied from two sibling projects. A running shared container is never created again by `pnpm worker up`: other
checkouts are using it.
