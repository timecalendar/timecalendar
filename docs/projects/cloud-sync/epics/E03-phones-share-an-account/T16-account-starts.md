---
kind: ticket
id: T16
epic: E03
status: planned
traces-to: [P03, P04, P06, P09, D04, D07, D11]
depends-on: [T51, T53]
size: L
confidence: medium
---

# T16: [timecalendar] An account starts only when the student asks for it, and can be switched off in a minute

## Outcome

A person who signed in can read whether they have an account and start one. Signing in alone creates nothing, and no
request can reach another person's account. Three switches pause sync, hide sign-in or stop new accounts within a minute.

## Scope

*The account*

- Token check: signature, issuer, `app` in the audience list, `typ`, `azp`. An account is found by issuer and subject.
- `GET /v1/account` and `POST /v1/account`. Both answers give the random id of the account. The app calls the first at each sign-in, and it moves the date of last use, at most once a day. T17 erases accounts by that date.
- Both answers carry `person`, and `POST` needs it: absent is 400, another person is `409 OTHER_ACCOUNT` before `410`, with nothing read or created ([design.md](../../design.md)).
- A guard for routes that name an account in the request: `409 OTHER_ACCOUNT` when it is not the one of the token, before anything is read.
- A test built from the list of routes calls every account route with another person's token, and fails when a new route is not covered.
- Request and duration metrics by outcome.

*The switches*

- `GET /v1/client-configuration` with the switches, the minimum version for sync, the first version that may offer sign-in, and
  nothing personal. Cached for 60 seconds. The two versions are in the table `client_version_limit` of T51.
- The switches in `feature_flag`. The account routes read them too. Signing out and deleting ignore them.
- The sign-in switch has one value for the phones and one for the website. The answer gives the one for the platform named in the version header. An unknown platform gets off.
- Without a row in the table, the setting `ACCOUNT_SWITCHES_DEFAULT` decides: on in local work, off everywhere else and when absent. T39 turns preprod on. The module's README says that enabling Flipt stops the table from being read, so the flags must exist there first.
- In `client-core/`: how an app reads the answer, keeps the last one, and hides sign-in when it never had one.

**Depends on:** it fills the routes and tables of T51, and its token check is proven with the login server of T53.

## Definition of done

- An ID token, a service token and a token of another client are refused.
- The anonymous routes behave as before, with the login server stopped and with every switch off. None of them reads a switch.

## Acceptance and verification

- Server tests with tokens signed by a local key, then with a token of the local login server.
- Tests of each switch and of the minimum version, with strange versions. A change in the table is visible in less than a minute.

## Product QA

QA: deferred-to-epic E03. No client calls these routes yet, and sign-in is not offered.

## Likely work sites and reading

- `server/src/modules/account/`, `client-configuration/`, `feature-flag/feature-flags.ts` and its `README.md`, `@lyrolab/nest-shared` for the guard
- [X04](../../research/X04-keycloak-spike.md) section 3.9, [R05](../../research/R05-auth.md) section 12, [R11](../../research/R11-testing-rollout.md) section 5.2, [R08](../../research/R08-privacy-security-ops.md) section 5.8

## Size and confidence drivers

The shared guard does not check everything. The table of switches and its cache exist.
