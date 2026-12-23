---
kind: ticket
id: T16
epic: E03
status: planned
traces-to: [P03, P04, P09, D04, D07]
depends-on: []
size: L
confidence: medium
---

# T16: [timecalendar] An account starts only when the student asks for it

## Outcome

A person who signed in can read whether they have an account and start one. Signing in alone creates nothing, and no request can reach another person's account.

## Scope

- Module `account`: table with its `epoch` and its list of restores, `GET /v1/account`, `POST /v1/account`. Both answers give the random id of the account.
- A guard for routes that name an account in the request: `409 OTHER_ACCOUNT` when it is not the one of the token, before anything is read.
- Token check: signature, issuer, audience, `typ`, `azp`. An account is found by issuer and subject.
- A login server for local work in `pnpm worker up`: one realm with French and English, the two clients, three students and stand-ins for Google and Apple.
- A test built from the list of routes calls every account route with another person's token, and fails when a new route is not covered.
- A test lists the tables with an account column and fails when one is not erased with the account.
- Request and duration metrics by outcome.
- Settings that are not secret: `OIDC_ISSUER`, `OIDC_AUDIENCE` and `KEYCLOAK_ADMIN_URL` for the server, the issuer and client id of each environment for the phone and the website. The preprod values are a small pull request in the platform repository.

## Definition of done

- An ID token, a service token and a token of another client are refused.
- The anonymous routes behave as before, with the login server stopped.

## Acceptance and verification

- Server tests with tokens signed by a local key.
- `pnpm worker up` on a clean clone, then sign-in as `alice`, with the steps in `server/README.md`.
- On the local login server, with the scripts `04-linking.mjs`, `04b-idp-link.mjs` and `04c-attacker.mjs` of X04: registering somebody's address first gives no access to their account, and two methods with one address are never linked before the first is proven.
- On the local login server: whether the lock after wrong passwords also blocks a renewal (case 28 of [edge-cases.md](../../edge-cases.md)), with the answer in the pull request.

## Product QA

QA: deferred-to-epic E03. No client calls these routes yet, and sign-in is not offered.

## Likely work sites and reading

- `server/src/modules/`, `@lyrolab/nest-shared` for the guard
- `server/docker-compose.worker.yml`, `worker.config.mjs`
- [R11](../../research/R11-testing-rollout.md) section 4.1, [X04](../../research/X04-keycloak-spike.md) sections 3.9 and 5, [R05](../../research/R05-auth.md) section 12

## Size and confidence drivers

The shared guard does not check everything. The local login server is new here and copied from two sibling projects.
