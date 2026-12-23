---
kind: ticket
id: T18
epic: E03
status: planned
traces-to: [P06, D11]
depends-on: [T04]
size: M
confidence: high
---

# T18: [timecalendar] Sync and sign-in can be switched off in a minute

## Outcome

Three switches pause sync, hide sign-in or stop new accounts, and a minimum version stops sync for one bad app version. The timetable works in every case.

## Scope

- `GET /v1/client-configuration` with the switches, the minimum version and nothing personal. Cached for 60 seconds.
- The switches in `feature_flag`. The account routes read them too. Signing out and deleting ignore them.
- The sign-in switch has one value for the phones and one for the website. The answer gives the one for the platform named in the version header that every app sends since v4.0. An unknown platform gets off.
- Without a row in the table, a setting of the environment decides: on in preprod and in local work, off everywhere else. The preprod value is a small pull request in the platform repository.
- The setting is `ACCOUNT_SWITCHES_DEFAULT`, off when absent. It gives the `defaultValue` of these flags in `FEATURE_FLAGS`. The module's README says that enabling Flipt stops the table from being read, so the flags must exist there first.
- Client side in `client-core/`: how an app reads the answer, keeps the last one, and hides sign-in when it never had one.
- The journey of a student without an account runs with every switch off.

**Depends on:** the reading side lives in the package of T04.

## Definition of done

- No route used without an account reads a switch.

## Acceptance and verification

- Tests of each switch and of the minimum version, with strange versions.
- A change in the table is visible in less than a minute.

## Product QA

QA: deferred-to-epic E03. Nothing reads the answer on a screen before T25.

## Likely work sites and reading

- `server/src/modules/feature-flag/feature-flags.ts`, its `README.md`
- [R11](../../research/R11-testing-rollout.md) section 5.2, [R08](../../research/R08-privacy-security-ops.md) section 5.8

## Size and confidence drivers

The table and its cache exist.
