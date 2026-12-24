# Delivery receipt: engine and server

Run `cloud-sync-server-1`, generation 1. Backend: T3 Code delegated tasks, at most 3 workers at once. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

| Ticket | Depends on | Status | Attempt | Pull request | Merged as | Review |
| --- | --- | --- | --- | --- | --- | --- |
| T50 | T04 | merged | 1 | #741 | `0920a76a` | R1, round 1: `change needed`, corrections C1 to C10 |
| T51 | none | building from `177b211f` | 1 | | | R1, before the merge |
| T19 | T50 | building from `0920a76a` | 1 | | | R2 |
| T42 | T50 | ready, starts when a place is free | | | | R2 |
| T20 | T50, T51 | waiting | | | | R2 |
| T16 | T51, T53 | waiting | | | | R2 |
| T17 | T51, T53 | waiting | | | | R2 |
| T21 | T50, T51 | waiting | | | | R2 |
| T36 | T51 | waiting | | | | R8. Its platform part before its merge |
| T54 | T19, T42, T16, T20, T21 | waiting. The half with the model follows T19 and T42 | | | | Its own, before the merge |

Request keys: `cloud-sync-server-1-<ticket>-a<attempt>`, and `-review-r<round>` for reviews.

**Next action:** when T51 returns, start its review with another model before the merge. When the review of T50 returns, correct the
contract in a small pull request if needed and tell the other threads, then start T42.

**Noted for the merge of T51:** T49 adds `POST /v1/calendars/sync` to the OpenAPI document (#744). T49 reports that a complete
regeneration of `openapi/javascript` does not compile, because `build.sh` breaks the type names of the export guide. T51 repairs the
script if that is small, else it takes only its own routes from the output, as #744 and #692 did. The second to merge keeps both sets of routes.

## Code only

This thread and its workers write code only. Production, the cluster, the shared login server, real secrets, consoles and spending belong to
the thread "Sign-in setup".

- A pull request in the platform repository (T36) is written, tested with stand-ins and reviewed here, then handed over with its link, what it
  changes and what to run after the merge. This thread never merges it.
- A new secret or setting is read by name, tested with a fake value, and the feature stays off without it. The setup thread receives the name
  and the purpose.
- A ticket is finished when its code is merged or handed over.

| Run still open, done by the setup thread | Ticket | Handed over | Result |
| --- | --- | --- | --- |
| Each support workflow, once on preprod | T36 | not yet | |
| Monthly job for unused accounts, on preprod | T17 | not yet | |
| Warning mail from the real sender | T17 | not yet | |
| Withdrawal at Apple with a real token | T17 | not yet | |

| Setting needed | Purpose | Ticket | Sent to the setup thread |
| --- | --- | --- | --- |
