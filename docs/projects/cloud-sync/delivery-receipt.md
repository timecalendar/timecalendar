# Delivery receipt: website

Run `web-parity-1`, generation 1. Backend: T3 Code delegated tasks. The mandate is in the [README](README.md#delivery).

| Ticket | Depends on | Status | Attempt | Pull request | Reviewed head | QA |
| --- | --- | --- | --- | --- | --- | --- |
| T03 | none | merged as `9cc803e1` | 1 | #727 | `e9d0d8fb`, approved in round 3 | renumbered, moved, cancelled and back over HTTP on that head. The activity screen itself is still to be opened on a phone |
| T04 | none | merged as `6eeecfdf` | 1 | #726 | `532c73c0`, approved in round 3 | workspace saved by the previous website reopened unchanged; rollback compared on 155 titles |
| T08 | T04 | merged as `56981303` | 1 | #732 | `55b044e7`, approved in round 2 | deferred to E01, exercised by T12 for the website. The replay equals the research on 73,464 edits |
| T11 | T04 | merged as `512f6679` | 1 | #735 | `5de7fc63`, changes asked in round 4; the repair at `37f580f6` read by the orchestrator, with 10,000 random edits | the previous website, then this one, with an old tab open, in Chromium, Firefox and WebKit |
| T12 | T03, T08, T11 | merged as `54675361` | 1 | #753 | review R5 | test feed at 1280 and 390 px: a class moved, given another id, cancelled, back again, and printing. On preprod in the three browsers |
| T13 | T11 | merged as `957ab8c7` | 1 | #751 | review R5 | add, change, repeat an edit from a class, remove and undo, on preprod in the three browsers |
| T14 | T11, T12, T08 | merged as `6b2f3abd` | 1 | #774 | review R5 | tasks of a personal event on preprod in the three browsers, at 390 and 1280 px: add, change the order, tick, remove, undo, reload, and the page of tasks |
| E02 | T11 to T14 | done | 1 | repairs in #907, #911 and #921 | tested at `8e9f19e7` | the whole website without an account, see [Integrated test](#integrated-test-e02-and-e04) |
| T48 | none | merged as `988c69c0` | 1 | #742 | review R6 | every public page, the calendar and printing on the built server, in the three browsers |
| T34 | T51, T53 | merged as `b7d399ff` | 1 | #772 | review R7, changes asked. Repaired in #798 (`96bfe5db`), read again by the reviewer | local login server. On preprod the deletion page only says where to write, in the three browsers, at 390 and 1280 px. Again after #798, with the sign-in settings of preprod. The sign-in stays off everywhere |
| T45 | T11, T50 | merged as `dad42c76` | 1 | #758 | review R6, see below | deferred to E04. The change of the database was tried on preprod in the three browsers |
| T44 | T11, T50 | merged as `91e8fbae` | 1 | #765 | review R6, see below | deferred to E04. On preprod no page has a word about an account, in the three browsers, at 390 and 1280 px |
| T57 | T12 to T14, T17, T34, T44, T45, T48, T54 | merged as `065eaddc`, `8e9f19e7` and `b34596e3`, its tests as `286c0e58` | 1 | #858, #885, #940, #883 | `299197c9` and `5d8db151`, each approved after repairs. #940 (`868434b4`) read by the orchestrator | the real server and login server in Chromium, Firefox and WebKit, see below. On preprod after #858, a student without an account sees no change, in the three browsers |
| E04 | T44, T45, T48, T57 | done | 1 | repairs in #908 and #932 | tested at `8e9f19e7`, again at `b839b3e5` | every journey of an account on the real server and login server, see [Integrated test](#integrated-test-e02-and-e04) |

At most three workers at a time. The order for the store, the menu and the details view, and the reviews R5, R6 and R7, are in the
[roadmap](roadmap.md#parallel-work).

## Review R5 (T12, T13, T14)

Round 1: changes asked, 11 findings, 3 of them blocking: a restored edit wrote over a newer exam mark, a full storage named the
wrong class, and a later edit of a task was not saved. Repaired in #814 (`7237b31a`) and #815 (`eb178150a`). Round 2: the
repairs hold, by the 145 tests of the project and by the variations that the reviewer wrote for the blocking findings. The
reviewer's session stopped before its written answer, so the orchestrator read its tests and its log, and closed the review.
Five rare cases, each of which needs several unlikely things at once, are accepted. After the merge, T11 to T14 and T34 were
tried again on preprod in the three browsers (`7237b31a`), with a calendar saved by the previous website.

## Review R6 (T44, T45, T48)

Round 1, at `91e8fbae`: 18 findings, one of them for students of today, repaired by #779 (`e597d205`), then for a full storage by
#796 (`5c501038`). The others need an account, which nobody can have. Round 2, on the repairs before their merge (#784 and #789): changes asked again, because
several repairs held only for the case that was named. The [advisor](decisions/D08-web-session-and-storage.md#approval)
then chose a design with fewer states, one account at a time in a browser, and #789 was written again to match.

Round 3, on #789 (`c1b36669c`) and #784 (`85232b4be`): nothing for students of today, nine faults for the day accounts open. A
random test of several pages, closed or asleep in the middle of their work, had found seven of them too. The advisor chose one
more rule, a page shows one calendar in its whole life, and stopped the full rounds: one review of the difference, then T57,
which has a review of its own.

- #837 (`7934c1b3d`) follows this rule. Its review found nothing for students of today and seven gaps that need an account. It
  was merged with the switch off, and #845 repairs the seven: each has the reviewer's own test, turned around. The random test
  passes on 2,000 seeds. The orchestrator read all of #845; there was no other round.
- Beside the review: a reload asks once (#829, `fbedb8167`), a calendar's name stays in the account (#838, `01281cc05`), and
  the sessions of the website have a small Valkey of their own.

## T57, in four parts

- **The connection** (#858) had two reviews of its own. The first stopped before its answer, and its findings were taken from
  its log: six repairs. The second, at `81447168`, found two that blocked: a sign-out did not count what another tab had set
  aside, and [Annuler] left the student signed in when the browser refuses its database. Both are repaired at `299197c9`,
  and the same reviewer approved that head after 600 random sessions.
- **The tests with the real server** (#883) run in CI for each browser, about 7 minutes each. With the tests of before
  and the reading of the change, they found three faults of the connection before its merge: a warning shown in the wrong tab after a deletion elsewhere, a second tab in Firefox that kept its
  data when it woke before the cookie was gone, and an exam mark of the phone that the website ignored on a personal event.
  The storage of the website passes the 4,792 scripts of the simulator.
- **Five small faults** (#885), for a full storage and for a sign-in in another tab during a sign-out. Its review found one
  that blocked and one that did not. Both are repaired at `5d8db151`, approved by the same reviewer.
- **Values that no copy will hold** (#940): when an older copy is already set aside and both sides hold a different value, the
  question at sign-in shows which values of this browser are erased, before the answer.

Preprod was tried after #837 (`7934c1b3`), #845 (`92ae1b19`) and #858 (`065eaddc`): T11 to T14, T34 and an import, all good in the
three browsers. The accounts are off there, so everything that needs one was tried on a local environment and in CI.

## Integrated test (E02 and E04)

One agent used the whole website as a student does, on a local environment with the real server and the real login server:
nine journeys, French and English, 390 and 1280 px, light and dark, keyboard. All of it in Chromium, the main paths again in
Firefox and WebKit.

- **First pass**, at `8e9f19e7`: 22 findings. The advisor decided the sentences and the choices ([README](README.md#approval-log)).
  The repairs are #907 for the calendar, #908 for the account and #902 for the error page of Apple. #911 repairs three
  tests that failed by chance, and #921 three faults on small screens.
- **Second pass**, on #908 with the new look of #900: the ten repaired points and a sign-in of another student through
  [Se reconnecter] pass. It found four more faults, and one of them was a false promise: "30 jours" where nothing is kept. All are repaired in
  #932, which also repairs two reports of the login thread.
- **Two reports that name an account wrongly or count too little**: an answer of the server about another account no longer
  erases the one that is kept (#892), and an edit that the account accepted counts as unsent until its last page has come (#942 for the website, #952 for
  the engine).
- **The identifier of a calendar** (#927) is in its menu, for a student who asks us to erase our copy of it.

Not tried: the real Google and Apple, a real phone, a screen reader, and Safari itself (WebKit is not all of Safari).

Preprod was tried again at `be1303d8`, which has all of this except #942 and #952: T11 to T14, T34 and an import, every step
good in the three browsers. WebKit wrote one message about the layout in its console, without an effect. The accounts are off there, so #942 and #952 are proven by their tests and by the
browser tests with the real server in CI.

**The website is ready for accounts.** The switch stays off until T39, which also waits for what the engine still has open.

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
