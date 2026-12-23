---
kind: ticket
id: T24
epic: E03
status: planned
traces-to: [P03, P06, D07, D11]
depends-on: []
size: S
confidence: high
---

# T24: [timecalendar] Version 4.0 can never receive accounts by an update

## Outcome

The version with accounts is a store version of its own. An over-the-air update made for it never reaches v4.0, and the reverse.

## Scope

- `fingerprint.config.js` with a value that names the generation of the app.
- CI prints the fingerprint of both generations and fails when they are equal.
- `mobile/RELEASES.md` explains the two cases. Until T26 is merged, an urgent correction of v4.0 needs a revert of T24 and T25 on main first, because both release workflows refuse a commit that is not on main. The fingerprint printed by CI proves the revert. After T26, a correction is a store build. It also states the condition of [D03](../../decisions/D03-device-memory.md): the first public build of this channel contains the queue of T26.
- The release notes of the pull request say when to merge: as late as possible, just before T25 needs it on the preview channel.

## Definition of done

- The two fingerprints differ on iOS and Android.

## Acceptance and verification

- Fingerprints computed on the real project, before and after.

## Product QA

QA: none. Nothing visible changes. The proof is the comparison in CI.

## Likely work sites and reading

- `mobile/app.config.ts:54`, `mobile/RELEASES.md`
- [Measurements on this project](../../../v4-launch/research/N01-native-parts.md), section on fingerprints
- [R11](../../research/R11-testing-rollout.md) section 6.1

## Size and confidence drivers

Measured on this project: the file changes the channel on both systems, and removing it gives back the channel of v4.0 exactly.
