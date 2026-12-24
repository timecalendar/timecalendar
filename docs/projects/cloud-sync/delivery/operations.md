# Delivery receipt: login, operations and texts

Run `cloud-sync-ops-1`, generation 1. Backend: T3 Code delegated tasks, at most two workers at a time. The mandate is in the
[README](../README.md#delivery). Plan revision `177b211f`.

| Ticket | Depends on | Status | Attempt | Pull request | Review | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T53 | none | in progress | 1 | | R1, just after the merge | none |
| T49, server | none | in progress | 1 | | before the merge | run over HTTP. The rest with the two other parts |
| T49, phone | T52, T43, T09 | waiting | | | before the merge | required, emulator |
| T49, website | T11, T49 server | waits for the server part | | | before the merge | required, browser |
| T02 | none | ready, next free worker | | | R8 | none |
| T22 | T53 | waiting | | | R7, with T25 and T34 | required, local login server |
| T35 | none | ready | | | R8 | none |
| T37 | T51, T17, T36 | waiting | | | R8. Platform parts reviewed, then handed over, not merged here | none. The preprod run is done by the setup thread |

This thread writes code only (owner, 2026-12-24). T39, the merges in the platform and Keycloak repositories, and the runs on preprod
belong to the thread "Sign-in setup". It is told when R7 is finished with its findings fixed, because T39 waits for it.

Runs still open there: none yet.

Task keys: `cloud-sync-ops-1-<ticket>-<role>-<n>`. Next action: when a worker finishes, check its proof, merge T53 and announce it to
the three other threads, start T02 and T22.
