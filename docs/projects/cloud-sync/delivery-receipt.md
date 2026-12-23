# Delivery receipt: web parity

Run `web-parity-1`, generation 1. Backend: T3 Code delegated tasks. The mandate is in the [README](README.md#delivery).

| Ticket | Depends on | Status | Attempt | Pull request | Reviewed head | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T03 | none | dispatched | 1 | | | required, on the ticket |
| T04 | none | dispatched | 1 | | | required, on the ticket |
| T08 | T04 | waiting | | | | deferred to E01, exercised by T12 for the website |
| T11 | T04 | waiting | | | | required, on the ticket |
| T12 | T03, T08, T11 | waiting | | | | required, on the ticket |
| T13 | T11 | waiting | | | | required, on the ticket |
| T14 | T12, T13 | waiting | | | | required, on the ticket |
| T15 | T14 | waiting | | | | deferred to E02 |
| E02 | T11 to T15 | waiting | | none | | integrated, Chromium, Firefox and WebKit |

At most three workers at a time. T11 to T15 change the web store and the menu, so only T12 and T13 may overlap.
