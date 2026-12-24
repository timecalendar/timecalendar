---
kind: ticket
id: T40
epic: E03
status: planned
traces-to: [P01, P02, P06, P09, D11]
depends-on: [T54, T56, T35, T36]
size: L
confidence: low
---

# T40: [timecalendar] Two real apps and one account, proven every night

## Outcome

A nightly run signs in on two emulators, edits on both, and checks that each shows what the other did.

## Scope

- Two new journeys: sign in and find my data, sign out and choose.
- One script that alternates between two emulators and waits for the server in between.
- The rehearsal of a restore with two devices ahead of it, of a device that missed two restores, and of a forgotten restore command, as scripts for a local environment.
- On iOS the CI runner has no Docker. The login server runs there from the Keycloak archive with Java, in the version used locally. If this takes more than half a day, the sign-in journeys run on Android only and the pull request says so.
- The list of journeys checked by `test_run_e2e.sh` is updated.
- The table of T35 is checked line by line on the finished apps, and the texts corrected where they differ.

**Depends on:** it drives the finished screens. The restore uses the command of T36, and the texts to check are those of T35.

## Definition of done

- Three runs in a row, started by hand on the branch, pass.

## Acceptance and verification

- Links to the three runs, with videos, and a dated note for each rehearsal.

## Product QA

QA: none. It is itself a check of the product.

## Likely work sites and reading

- `mobile/.maestro/`, `mobile/e2e/README.md:117` (five journeys at most)
- [R11](../../research/R11-testing-rollout.md) sections 3.6 and 9
- [X07](../../research/X07-two-devices.md): the first half day, done on 2026-12-24, with the script and the design to use

## Size and confidence drivers

No documented way to make two devices react to each other. A first half day decides: a script between two runs, or one run per device. That search can start before the screens are finished.
