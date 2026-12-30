---
kind: epic
id: E03
status: done
traces-to: [P01, P02, P03, P04, P05, P06, P09, D01, D02, D03, D04, D05, D07, D10, D11, D12]
depends-on: [E01]
---

# E03: My phones share my timetable and everything I wrote

## Outcome

A student who chooses to sign in finds the same calendars, events, tasks, colours, hidden classes and exam
marks on another phone or tablet, iPhone or Android. They can sign out, and delete the account, without
surprise. A student who never signs in sees one extra line in Settings and one on the school picker of the first launch.

It has value before the website joins. It is built next to E01, not after it: only the tickets that join the phone need the
end of E01. Everything reaches production switched off, so the owner can still decide not to open it.

## Demonstration

1. An Android phone with 5 calendars, 200 events, 500 tasks, 100 hidden classes and 60 subjects signs in.
   A new iPhone signs in and shows the same.
2. Both go offline. Each edits another field of one event, and one deletes another event the other has just
   edited. Back online, both show the same, and the discarded text is offered back.
3. A classmate's tablet with the same school timetable signs in by mistake. It asks, and the
   cross at the top of the question leaves both sides unchanged.
4. Sync is paused from the server. Nothing changes on the phones, edits leave when it resumes.
5. The account is deleted on one phone. The other keeps its data and says why.

## Integrated QA

QA: required, on this epic, after all its tickets and repairs are merged.

| Journey | Covered by |
| --- | --- |
| First sign-in with Google, Apple and email, French and English, cancelled and completed | T16, T22, T25 |
| Empty phone, full account; full phone, empty account; both full; same school timetable, two people | T55, T56, T28, T21, T42 |
| A recorded move from Android to iPhone, and from iPhone to Android | T55, T56 |
| Edits on two phones, online, offline, killed, with a form open | T54, T55, T26, T43, T40 |
| A deletion against an edit | T30, T56 |
| Deleting and renaming a calendar, signed in and signed out | T30, T56 |
| Sign out and keep, sign out and remove, return, other account, sign out other devices | T29, T56 |
| Session ended, server paused, new accounts stopped, app too old, refused item | T16, T30, T56 |
| Deletion on the phone and on the public page, seen from the other phone | T17, T29, T34 |
| Restore of the database with phones ahead of it | T40, T37, T36, T42 |
| Every text about data read against what happens | T35, T40 |
| The whole app with the login service unreachable and no account | T25, T16 |

Run with preview builds against preprod on an iPhone simulator and an Android emulator. Journeys that turn a
switch, end a session at the login service or restore the database run on a local environment. The alerts of T37 and the
erasure of unused accounts of T17 have no product journey: their proof is in their own tickets.

## Definition of done

- The five demonstrations work: 4 on a local environment, the others on preprod.
- The simulator passes against the real server: every planted bug is found, every script written by hand is green, and no
  alarm of a complete run is a new loss that needs one rare thing or none ([D02](../../decisions/D02-conflict-rules.md)).
  The release run is asked before volunteers are invited, not before the epic is closed
  ([roadmap](../../roadmap.md#after-delivery)).
- The rehearsals listed in [design.md](../../design.md) each have a dated note.
- Sync, sign-in and new accounts are switched off in production.

## Tickets

- T16: An account starts only when the student asks for it, and can be switched off in a minute ([T16](T16-account-starts.md))
- T17: Deleting an account leaves nothing behind ([T17](T17-account-deletion.md))
- T19: Devices always agree, proven by thousands of random scripts ([T19](T19-sync-core.md))
- T20: The server keeps a student's records and returns what changed ([T20](T20-sync-endpoint.md))
- T21: An account holds calendars that others may share ([T21](T21-sync-calendars.md))
- T22: The sign-in pages speak TimeCalendar's language ([T22](T22-login-pages.md))
- T25: Sign in from Settings, and stay signed in ([T25](T25-phone-session.md))
- T26: The phone remembers what has not been sent ([T26](T26-phone-capture.md))
- T27: The phone syncs at the right moments, and the screens follow ([T27](T27-phone-sync.md))
- T28: Joining a full account adds, and never replaces without saying ([T28](T28-phone-joining.md))
- T29: Leaving: sign out, sign out the others, delete the account ([T29](T29-phone-sign-out.md))
- T30: The student understands what sync does with their data ([T30](T30-phone-paused.md))
- T34: The website signs in safely, and a public page deletes an account without the app ([T34](T34-deletion-page.md))
- T35: What we publish is what the app does ([T35](T35-honest-texts.md))
- T36: Support can help without reading a student's notes ([T36](T36-support-tools.md))
- T37: Accounts are right after a restore of the database, and we know when sync is broken ([T37](T37-restored-database-and-alerts.md))
- T39: Joining the login: real Google and Apple on preprod, production ready and switched off ([T39](T39-production-realm.md))
- T40: Two real apps and one account, proven every night ([T40](T40-two-phones-proof.md))
- T42: One comparison repairs a restored server and joins two sets of data ([T42](T42-repair-and-joining.md))
- T43: A form saves only what the student changed ([T43](T43-forms-save-changes.md))
- T50: Everyone builds against one sync contract ([T50](T50-sync-contract.md))
- T51: The server has its tables and routes, and answers "not yet" ([T51](T51-server-contract.md))
- T53: A login server for local work ([T53](T53-local-login.md))
- T54: Joining the engine and the server: the random scripts pass on the real one ([T54](T54-join-server.md))
- T55: Joining the phone: a second phone shows what the first one has ([T55](T55-join-first-phones.md))
- T56: Joining the phone: two full phones, trouble, and leaving ([T56](T56-join-full-phones.md))
