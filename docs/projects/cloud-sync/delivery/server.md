# Delivery receipt: engine and server

Run `cloud-sync-server-1`, generation 1. Backend: T3 Code delegated tasks, at most 3 workers at once. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

| Ticket | Depends on | Status | Attempt | Pull request | Merged as | Review |
| --- | --- | --- | --- | --- | --- | --- |
| T50 | T04 | building from `177b211f` | 1 | | | R1, right after the merge |
| T51 | none | building from `177b211f` | 1 | | | R1, before the merge |
| T19 | T50 | waiting | | | | R2 |
| T42 | T50 | waiting | | | | R2 |
| T20 | T50, T51 | waiting | | | | R2 |
| T16 | T51, T53 | waiting | | | | R2 |
| T17 | T51, T53 | waiting | | | | R2 |
| T21 | T50, T51 | waiting | | | | R2 |
| T36 | T51 | waiting | | | | R8. Its platform part before its merge |
| T54 | T19, T42, T16, T20, T21 | waiting. The half with the model follows T19 and T42 | | | | Its own, before the merge |

Request keys: `cloud-sync-server-1-<ticket>-a<attempt>`, and `-review-r<round>` for reviews.

**Next action:** when T51 returns, start its review with another model. When T50 returns, check its proofs, merge, tell the
other threads, start its review, T19 and T42.

**Noted for the merge of T51:** T49 adds `POST /v1/calendars/sync` to the OpenAPI document. The second of the two to merge
generates both clients again, and never merges the generated files by hand.
