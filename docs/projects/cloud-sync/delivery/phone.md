# Delivery receipt: phone

Run `cloud-sync-phone-1`, generation 1. Backend: T3 Code delegated tasks, at most four workers at a time. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

This thread writes code only (owner, 2026-12-24). Production, the login server, secrets, store builds and T39 belong to the thread
"Sign-in setup". Accounts stay off everywhere until T39.

The proofs of each ticket were read by the orchestrator before the merge. R3 and R4 were made by another model than the author.

| Ticket | Status | Pull request | Repairs and later parts | Review |
| --- | --- | --- | --- | --- |
| T52 | done | #739 | | proofs read by the orchestrator |
| T58 | done | #740 | | proofs read by the orchestrator |
| T28 | done | #761 | #750, the test with two phones | R4 |
| T29 | done | #762 | #835, #841 | R4 |
| T09 | done | #773 | #823 | R3 |
| T10 | done | #778, #799 | #823 | R3, one advisor round |
| T25 | done | #777 | #806, #807 | R7, twice |
| T43 | done | #787 | #823 | R3 |
| T26 | done | #770 | #823 | R3 |
| T27 | done | #793 | #823 | R3, one advisor round |
| T30 | done | #795 | #830, #839 | R4 |
| T55 | done | #825, #836, #879 | #834, #875, #887, #915, #962 | each part before its merge, by another model, up to four rounds |
| T56 | done | #877 | #878, #939 | before the merge, by another model |
| T40 | done | #918, #919, #923, #929 | #937, #957 | R8, accepted |

Made beside the tickets: green phone checks asked before a production release (#764), another runtime version when the shape of the data
changes (#884), the types and required fields of each sync format held by a test (#889), the simulator of the engine played on the phone's
own storage (#950, #953), a build cache of its own for each checkout (#978), and the link of a calendar given whenever the phone holds one
(#983). Without the build cache of its own, a build could hold the pages of another checkout of the same computer.

## Reviews

- R3 (T09, T10, T43, T26, T27) found 2 critical, 8 major and 2 minor points. Repaired in #823 and in T55. The reviewer read #823 three
  times. Its last two small repairs were read again in R4.
- R4 (T28, T29, T30 and the repairs of the calendar's own name) found 7 major and 3 minor points, none of them without an account.
  Repaired in #825, #835, #839, #841 and #878.
- An undo (#962) was refused twice by the reviewer and accepted the third time. It could lose a task, or write it twice.

## Decisions of the advisor

All by Claude Opus 5.6 xhigh, on 2026-12-24 and 2026-12-25; mandate: "auto until the end". The text of each verdict is applied where the
decision lives.

| Subject | Task | Verdict |
| --- | --- | --- |
| T10: cost of 1,000 marks, a marked exam whose class is gone | `cloud-sync-phone-1-advisor-T10-r1` | `approve_with_edits` |
| T27: how the screens follow | `cloud-sync-phone-1-advisor-T27-r1` | `approve_with_edits` |
| R4: the copy set aside, the name typed at an import | `cloud-sync-phone-1-advisor-R4-r1` | `approve_with_edits` |
| T55: how long a touch waits when records arrive, the nightly journeys | `cloud-sync-phone-1-advisor-T55-r1` | `approve_with_edits`, #825 and #879 |
| A phone that goes back to an older version | `cloud-sync-phone-1-advisor-older-version-r1` | option A, held by the runtime version, #884 |
| Fields this version does not know | `cloud-sync-phone-1-advisor-learned-fields-r1` | `approve_with_edits`, #875, #887 and #889 |
| Undo after [Keep] | `cloud-sync-phone-1-advisor-undo-after-keep-r1` | applied in #887 |
| Published texts | `cloud-sync-phone-1-advisor-T40C-r1` and `-r2` | `approve_with_edits` |
| A restore that forgets a text brought back | `cloud-sync-phone-1-advisor-restore-forgotten-r1` | `approve_with_edits` |
| An undo is played once | `cloud-sync-phone-1-advisor-undo-once-r1` | `approve_with_edits` |

## Proofs on a real engine

- **Update from the previous build, Android.** Full database, `ee1ef1afb` to `9b673e8be`, back, and forward again: 0 lost, 0 changed.
- **Update from the previous build, iPhone simulator.** 5 calendars, 600 classes, 201 personal events, 501 tasks, 60 subjects and 35
  changes waiting, `ee1ef1afb` to `d7db67ad8`: 79 checks, 0 lost, 0 changed.
- **Ten screens on the iPhone simulator**, in French and in English: sign-in, joining, what is not kept, signing out with each choice, the
  copy set aside, deleting a calendar and the account, the subject sheet, undo, and the largest text.
- **The nightly journeys, Android and iPhone**, on a `main` with #724, #825 and #855: green (run 51771918265).
- **Two phones and one account, every night.** Three runs in a row passed on Android before R8. Runs by hand passed after each repair.

## Not proven

- A real iPhone, a tablet, the real pages of Apple and Google, real notifications and alarms.
- On an iPhone: taps faster than 0.4 second, a long press on the back button, the widget, and joining with repeating events (#970).
- An app stopped in the middle of a database update or of the restore of a copy.
- An update that comes from the store.
- Fast swipes in a calendar of 900 classes.

## Known limits, accepted

- Two sign-ins with two methods make two persons.
- An undo tapped after [Do not add] still sends its text. Several undos given together in the wrong order can miss one.
- On Tasks, a fast second tap on "Undo" can open the empty form of a new task. Nothing is written.
- A calendar kept at the sign-out, then an account deleted on another device: the next start asks nothing about the kept data.
- An item deleted in the account is listed with the values that were not kept.
- Two personal events whose ids differ only by blanks are taken as one.
- A new install that opens the account page by a link lands on Welcome.
- A test phone that joined an account with a build older than #915 can hold a private calendar name as a shared one.
- After [Remove], the page is empty for up to one second.
- An e-mail address of about 60 letters is cut on the account page at the largest text.
- Home lists an event that passes midnight on both days, with its first hour. This is older than accounts.
- "Colour" on the account page and "Color" on the subject sheet, straight and curly apostrophes: mixed in the whole app.

## Still open

- The first planned night with two phones, 2026-12-26.
- The integrated QA of [E01](../epics/E01-reliable-calendar/README.md) and [E03](../epics/E03-phones-share-an-account/README.md). E01 waits
  for the phone journeys of the night: passed twice in full, and once more in full on `main` after the last repair. E03 waits for T39.
- Before the public version: publish, go back, and see the phone land on the version of the store ("Sign-in setup").

Task keys: `cloud-sync-phone-1-<ticket>-<role>-<n>`.
