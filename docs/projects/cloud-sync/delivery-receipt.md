# Delivery receipt: web parity

Run `web-parity-1`, generation 1. Backend: T3 Code delegated tasks. The mandate is in the [README](README.md#delivery).

| Ticket | Depends on | Status | Attempt | Pull request | Reviewed head | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T03 | none | merged as `9cc803e1` | 1 | #727 | `e9d0d8fb`, approved in round 3 | renumbered, moved, cancelled and back over HTTP on that head. The activity screen itself is still to be opened on a phone |
| T04 | none | merged as `6eeecfdf` | 1 | #726 | `532c73c0`, approved in round 3 | workspace saved by the previous website reopened unchanged; rollback compared on 155 titles |
| T08 | T04 | merged as `56981303` | 1 | #732 | `55b044e7`, approved in round 2 | deferred to E01, exercised by T12 for the website. The replay equals the research on 73,464 edits |
| T11 | T04 | dispatched | 1 | | | required, on the ticket |
| T12 | T03, T08, T11 | waiting | | | | required, on the ticket |
| T13 | T11 | waiting | | | | required, on the ticket |
| T14 | T12, T13 | waiting | | | | required, on the ticket |
| T15 | T14 | waiting | | | | deferred to E02 |
| E02 | T11 to T15 | waiting | | none | | integrated, Chromium, Firefox and WebKit |

At most three workers at a time. T11 to T15 change the web store and the menu, so only T12 and T13 may overlap.

## Found on the way, outside these tickets

- **Notifications can hide a cancelled class.** `merge-calendar-changes.ts` groups the changes of one message by id. When
  a school cancels a class and gives its id to another one before the message leaves, only the second is told. This is
  older than T03. It concerns mainly daily summaries, sometimes hourly ones: a calendar is fetched at most every 30
  minutes and "immediately" leaves every 5 minutes. A correction needs whole subscriber groups in each batch, a comparison of the first and last state, a
  check of the query plan, and protection against a message sent twice when a job runs again.
- **A class moved far away sends no message.** The day filter reads only the new date. With the default of 7 days, a class
  moved from tomorrow to three weeks later is not announced. Older than T03, and it concerns every subscriber, so it
  comes first in a ticket about notifications. That ticket needs the owner's approval: the mandate covers eight.
- **A later message can replace an earlier one on the phone**, because `fcm-push-builder.ts` uses the class id as the key
  that replaces messages. Read in the code, not reproduced.
- **The website cuts titles at 300 characters** before it looks for exams and subjects, and the phone does not. T11 keeps the
  whole title and uses it to find exams. Edits keep today's key until [T45](epics/E04-browser-joins/T45-web-sync.md) converts them.
- **The website offers four emoji that the phone drops.** One common set is needed before sync.
