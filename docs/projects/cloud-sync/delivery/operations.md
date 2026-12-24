# Delivery receipt: login, operations and texts

Run `cloud-sync-ops-1`, generation 1. Backend: T3 Code delegated tasks, at most two workers at a time. The mandate is in the
[README](../README.md#delivery). Plan revision `177b211f`.

| Ticket | Depends on | Status | Attempt | Pull request | Review | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T53 | none | done | 1 | #743, repairs #747 | R1, by another model: findings fixed in #747 | none |
| T49, server | none | done | 1 | #744 | before the merge, by another model: changes needed, all settled. One of them by the advisor: a failed refresh of one calendar is logged and does not fail the answer | run over HTTP and in a terminal. The rest with the two other parts |
| T49, phone | T52, T43, T09 | waits for T43 and T09 | | | before the merge | required, emulator |
| T49, website | T11, T49 server | in progress | 1 | #759 | before the merge, by another model: changes needed, being repaired | required, browser |
| T02 | none | done | 1 | #752 | R8, still to do | none |
| T22 | T53 | done | 1 | #756, and the label of the first password | R7, with T25 and T34, still to do | passed on a local login server with the theme |
| T35 | none | done | 2 | #763, and the corrections of the advisor | R8, still to do | none |
| T37 | T51, T17, T36 | waiting | | | R8. Platform parts reviewed, then handed over, not merged here | none. The preprod run is done by the setup thread |

#746 corrected the decision and the tickets about the token of Apple. Attempt 1 of T35 never started: its checkout timed out.

This thread writes code only (owner, 2026-12-24). T39, the merges in the platform and Keycloak repositories, and the runs on preprod
belong to the thread "Sign-in setup". It is told when R7 is finished with its findings fixed, because T39 waits for it.

Runs still open there: publish the image of the theme (the right to write the package), put the theme in the login image, set it on
the realms, then one real sign-up and one reset on a phone. Not verified before that: a real mail program, Safari, a screen reader.

To follow: `calendar_sync_total` counts a success before the calendar is saved.

Task keys: `cloud-sync-ops-1-<ticket>-<role>-<n>`. Next action: when a worker finishes, check its proof. The website part of T49 is
reviewed before its merge.
