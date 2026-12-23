---
kind: epic
id: E03
status: planned
traces-to: [P01, P02, P03, P04, P05, P06, P09, D01, D02, D03, D04, D05, D07, D10, D11, D12]
depends-on: [E01]
---

# E03: My phones share my timetable and everything I wrote

## Outcome

A student who chooses to sign in finds the same calendars, events, tasks, colours, hidden classes and exam
marks on another phone or tablet, iPhone or Android. They can sign out, and delete the account, without
surprise. A student who never signs in sees one extra line in Settings and one on the school picker of the first launch.

The owner can decide after E01 not to start it. It has value before the website joins.

## Demonstration

1. An Android phone with 5 calendars, 200 events, 500 tasks, 100 hidden classes and 60 subjects signs in.
   A new iPhone signs in and shows the same.
2. Both go offline. Each edits another field of one event, and one deletes another event the other has just
   edited. Back online, both show the same, and the discarded text is offered back.
3. A classmate's tablet with the same school timetable signs in by mistake. It asks, and [Annuler] leaves
   both sides unchanged.
4. Sync is paused from the server. Nothing changes on the phones, edits leave when it resumes.
5. The account is deleted on one phone. The other keeps its data and says why.

## Integrated QA

QA: required, on this epic, after all its tickets and repairs are merged.

| Journey | Covered by |
| --- | --- |
| First sign-in with Google, Apple and email, French and English, cancelled and completed | T16, T22, T25 |
| Empty phone, full account; full phone, empty account; both full; same school timetable, two people | T27, T28, T21, T42 |
| A recorded move from Android to iPhone, and from iPhone to Android | T27, T28 |
| Edits on two phones, online, offline, killed, with a form open | T19, T20, T26, T43, T40 |
| A deletion against an edit | T27, T31 |
| Deleting and renaming a calendar, signed in and signed out | T31 |
| Sign out and keep, sign out and remove, return, other account, sign out other devices | T29, T33 |
| Session ended, server paused, new accounts stopped, app too old, refused item | T18, T30, T24 |
| Deletion on the phone and on the public page, seen from the other phone | T17, T32, T34 |
| Restore of the database with phones ahead of it | T40, T37, T36, T42 |
| Every text about data read against what happens | T35 |
| The whole app with the login service unreachable and no account | T25, T18 |

Run with preview builds against preprod on an iPhone simulator and an Android emulator. Journeys that turn a
switch, end a session at the login service or restore the database run on a local environment. T39,
T38 and T41 have no product journey: their proof is in their own tickets.

## Definition of done

- The five demonstrations work: 4 on a local environment, the others on preprod.
- The simulator passed 14 nights in a row against the real server, with every planted bug found.
- The rehearsals listed in [design.md](../../design.md) each have a dated note.
- Sync, sign-in and new accounts are switched off in production.

## Tickets

- T16: An account starts only when the student asks for it ([T16](T16-account-starts.md))
- T17: Deleting an account leaves nothing behind ([T17](T17-account-deletion.md))
- T18: Sync and sign-in can be switched off in a minute ([T18](T18-switches.md))
- T19: Devices always agree, proven by thousands of random scripts ([T19](T19-sync-core.md))
- T20: The server keeps a student's records and returns what changed ([T20](T20-sync-endpoint.md))
- T21: An account holds calendars that others may share ([T21](T21-sync-calendars.md))
- T22: The sign-in pages speak TimeCalendar's language ([T22](T22-login-pages.md))
- T23: The shared login server offers the TimeCalendar pages ([T23](T23-login-image.md))
- T24: Version 4.0 can never receive accounts by an update ([T24](T24-separate-channel.md))
- T25: Sign in from Settings, and stay signed in ([T25](T25-phone-session.md))
- T26: The phone remembers what has not been sent ([T26](T26-phone-capture.md))
- T27: A new phone finds everything ([T27](T27-phone-sync.md))
- T28: Joining a full account adds, and never replaces without saying ([T28](T28-phone-joining.md))
- T29: Signing out asks what stays on the phone ([T29](T29-phone-sign-out.md))
- T30: When sync stops, the student understands why ([T30](T30-phone-paused.md))
- T31: A text thrown away by a deletion is offered back ([T31](T31-discarded-text.md))
- T32: Delete the account from the phone ([T32](T32-phone-deletion.md))
- T33: Sign out my other devices ([T33](T33-other-devices.md))
- T34: A public page to delete an account without the app ([T34](T34-deletion-page.md))
- T35: What we publish is what the app does ([T35](T35-honest-texts.md))
- T36: Support can help without reading a student's notes ([T36](T36-support-tools.md))
- T37: The database can be restored without the provider's help ([T37](T37-backup-restore.md))
- T38: We know before the students when sync is broken ([T38](T38-alerts.md))
- T39: Production is ready, and switched off ([T39](T39-production-realm.md))
- T40: Two real apps and one account, proven every night ([T40](T40-two-phones-proof.md))
- T41: An account unused for two years is deleted, after a warning ([T41](T41-unused-accounts.md))
- T42: A device repairs the server after a restore, and two sets of data join ([T42](T42-repair-and-joining.md))
- T43: A form saves only what the student changed ([T43](T43-forms-save-changes.md))
