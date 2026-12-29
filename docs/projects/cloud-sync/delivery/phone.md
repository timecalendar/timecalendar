# Delivery receipt: phone

Run `cloud-sync-phone-1`, generation 1. Backend: T3 Code delegated tasks, at most four workers at a time. The mandate is in the
[README](../README.md#delivery), the order and the reviews are in the [roadmap](../roadmap.md).

This thread writes code only (owner, 2026-12-24). Production, the login server, secrets, store builds and T39 belong to the thread
"Sign-in setup". Accounts are on in preprod since 2026-12-26, and off in production.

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

After the tickets, the last checks found these faults. Each one was repaired in a pull request of its own:

| What a student could meet | Pull request |
| --- | --- |
| Texts removed with "Remove from this phone" stayed readable in the files of the app | #1094 |
| An iPhone kept a copy of the server's answers about one student | #1100, on the server |
| The largest text size cut the end of a row, the advice about sensitive data included | #1101 |
| On an iPhone, a page came back under its header after a moment out of the app | #1105 |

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

## Last check of E01

Played on `ddeb536c1`, on 2026-12-28 and 29: Android emulator in CI, iPhone 17 simulator with iOS 27, and the website.

- The four demonstrations and the six journeys pass on the two phones, and on the website where they apply. The returns after 5, 15 and
  60 minutes, online and offline, were real waits on the phones.
- Demonstrations 3 and 4 ran on preprod. The iPhone used a development build for them, not the preview build.
- The phone journeys of the night: green on 2026-12-27 and 2026-12-28, then once in full on `main`, run 52352172856.
- The update from the Flutter app: no edit lost, in CI with named calendars, then on an Android emulator with an unnamed one (#1103).
- The first tap in a form that has just opened: 50 of 50 on the iPhone. Two opens of one class from the widget: right on both phones.
- One fault, repaired in #1105: 56 returns without a wrong one, and the keyboard, the rotation and the largest text played again.

## Last check of E03, the part of the phones

Played with 5 calendars, 201 events, 500 tasks, 60 subjects and 100 marks. The last three journeys ran on `58e8ec535`.

| Demonstration | Where | Result |
| --- | --- | --- |
| 1. Two phones show the same | Local and preprod | Pass. From iPhone to Android, 866 records have the same ids and the same values |
| 2. Both offline, then back | Local with both phones offline. On preprod only Android was offline | Pass. Both deletions win, one event keeps the two changes, each text is offered where D02 says, and a restored one lives once |
| 3. A classmate's phone, closed at the question | Preprod | Pass |
| 4. Sync paused from the server | Local | Pass |
| 5. The account deleted on one phone | Local and preprod | Pass. No row of the account stays but the one that says it is closed, and a second student with the same titles keeps every row |

## Not proven

- By this thread: a real iPhone and a tablet. The owner signed in with Google and Apple on a real iPhone ([setup.md](setup.md)).
- VoiceOver on a real iPhone, real notifications and alarms, and a paired watch that empties when an account leaves.
- On an iPhone: the update from the Flutter app, the update of this check while signed in, and two taps less than one second apart.
- Both phones offline with Android back first. Only the iPhone first was played.
- How long an open iPhone says nothing after the account was deleted on the public page. Nothing in 45 seconds, said at the next start.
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
- After "Remove from this phone", the picture of the app switcher stays when the app is stopped without leaving it first. The file of the
  widget empties about 8 seconds later.
- The server reads the calendar of one school at most every 30 minutes. A change can take that long to show.

## Still open

- Before the public version 4: `30593e87a` (#1094) and `a108009e4` (#1105) in the store build, and `4e3758738` (#1100) on the production
  server. The server has it since 2026-12-29.
- Before the store build: #1107, by the thread "Apple Watch". The app crashed twice in about 320 starts on an iPhone simulator, inside
  Apple's framework for the watch. The test simulators run without the service that this framework needs. A real iPhone has it, so nothing
  shows that a student can meet this crash.
- Before the public version: publish, go back, and see the phone land on the version of the store ("Sign-in setup").

Task keys: `cloud-sync-phone-1-<ticket>-<role>-<n>`.
