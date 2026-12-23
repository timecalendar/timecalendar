# A01. Attack on C02 and C03, by the author of C01 (smallest design)

Written 2026-12-23. Attacked: C02 (textbook) and C03 (student first). Used as evidence: X01, X02, X03, X05, R10, V01.
I did not read A02, A03 or A04, to stay independent. X06 had no result yet when I wrote this.

Labels: **OBSERVED** (I ran it or read it), **INFER**, **NOT CHECKED**.
"Transcription" means: I copied the written rule of the design into a small script and ran the sequence (`/tmp/cloud-sync-spikes/a01/designs.mjs`). It tests the rule as written, not a real implementation, because none exists.

## 1. Verdict in 10 lines

1. **What survives in all designs:** one generic record table, one lock and one counter per account, merge per field, start and end as one field, null different from absent, epoch plus restore point, shared school calendars never deleted by a client.
2. **My own capture method (compare with a saved base) should be dropped.** It loses edits in three sequences, and it closes the door on edit times for ever (section 2.3).
3. **C02's `soft` flag should be dropped.** It loses typed text on a restored phone, and most of C02's client states exist to serve it.
4. **C02's "Annuler cette connexion" should be dropped as written.** It can delete another device's work from the account up to 30 days later.
5. **C03's "last typed wins" is sound with honest clocks, but has three holes as written:** upload at sign-in, server restore, and a clock that corrects itself on reconnect.
6. **C03's "same school feed means same student" is false.** It can put a friend's private events into an account with no question.
7. **The mass-delete brake in both designs can fire on one normal tap,** and then either stops sync or undoes the student's deletes.
8. **The queue: none of the three as written.** Use names, where each entry gets a random id when the edit is made (section 2.4). About 19,000 random scripts on real databases: one known weaker case, and one failure that did not repeat.
9. **Arrival order now, with the age of the edit and `base` sent from day one.** This is C03's own fallback, and it is the better decision.
10. C02 (47 to 54 pull requests) and C03 (44 tickets) are both too big in the same places: section 4, D8.

## 2. Attacks that succeeded, worst first

### 2.1 On C02

**C02-1. "Annuler cette connexion" deletes the work of other devices.** (3.5, 4.2. OBSERVED by reading, consequence INFER.)

| Step | Device | Action |
| --- | --- | --- |
| Day 1 | Old phone | Joins the account with "Tout réunir". It adds the personal event "Projet" and one calendar |
| Days 2 to 20 | Laptop | The student adds 6 tasks to "Projet". The event itself is not edited |
| Day 21 | Old phone | The student taps "Annuler cette connexion", to disconnect this phone |

- The event was added by this phone and "nobody edited it since", so it is deleted from the account. `onDelete` in 4.2 then deletes every task it owns, so the laptop's 6 tasks go too. The calendar leaves the laptop. The phone goes back to its state of day 1.
- **Harm:** three weeks of work lost on every device, through a button whose name says "cancel this connection".
- **It also cannot be built as written.** "Nobody edited since" needs a version per record. C02 3.13 says the phone does not keep one.
- **Smallest fix:** undo never touches the account. It only puts the local copy back, as C03 does.

**C02-2. A restored phone loses a typed text because another device changed something else.** (5.5. OBSERVED, transcription.)

1. The phone, offline, gets a new event description of 40 lines. It is not sent. The phone's backup runs. The phone is lost.
2. On the laptop the student changes only the **colour** of this event. The record goes to version 60.
3. The backup is restored on a new phone, which last looked at version 50. All its unsent rows become `soft`. The student signs in.
4. The rule compares the version of the **record**: 60 > 50, so "somebody wrote since we last looked: take it, drop the soft row".

- **Harm:** the new description is replaced by the old one, in silence. X01's queue and even my C01 keep it.
- **Smallest fix:** give each edit its own id. A copied queue is then harmless and no `soft` state is needed for copies.

**C02-3. The brake can fire on one normal tap, and then all sync stops.** (5.8, 5.4.)

1. A student has 38 tasks, 22 of them under the personal event "Déménagement".
2. The student deletes that event. The app deletes its tasks in the same transaction (OBSERVED, `mobile/src/features/personal-events/data/repository.ts:95`).
3. The freeze contains 22 task deletes: more than 20, and more than half of the tasks. `hold = 'mass_delete'`.
4. `hold` is the first line of the state table, with the action "Nothing". So downloads stop too.

- **Harm:** this phone receives and sends nothing. The question waits in the account screen, and nothing sends the student there. How often: NOT CHECKED, probably rare.
- **Smallest fix:** remove it. If it stays, count only deletes whose parent is not deleted, and never stop downloads.

**C02-4. The hard `*` grows after it was made.** (5.3, 5.5. OBSERVED, transcription. The window is short.)

1. The phone is signed out with "keep". The student puts an emoji on "Algèbre", which had no style: one hard `*`.
2. The student signs in again. The merge brings the colour "bleu" from the account. The app is killed before the first send.
3. On the laptop the student changes the colour to "vert".
4. The phone opens. `*` means "every field whose local value is not null", which now includes "bleu".

- **Harm:** "bleu", which nobody typed on this phone, beats "vert". C02 narrows only a soft `*` after a merge.
- **Smallest fix:** a creation stores a fixed list of field names.

**C02-5. Complexity that does not pay.** Four queue row states (`soft`, `sent`, `*` or `-`, `refused`), five phases, `sync_batch`, `retry`, `forgotten`, `install_id` in two places, a weekly full download, and a dot on the Settings icon. With an id per edit, `soft` for copies, `sent`, `sync_batch`, `retry`, `forgotten` and `install_id` have no job left (OBSERVED: my variant runs without them). C02 itself calls `soft` its weakest point (section 11).

### 2.2 On C03

**C03-1. "Same school feed means same student" is false.** (2.3, variant B.)

1. Inès and Tom are in the same group and imported the same school feed. Tom's tablet also holds "Rendez-vous médecin" and 9 private tasks.
2. Inès borrows the tablet and signs in, to check a room.
3. Every calendar on the tablet is also in Inès's account. Variant B: **no question**.

- **Harm:** Tom's medical appointment and tasks are in Inès's account and on Inès's phone. Tom's tablet shows Inès's data. The local copy repairs the tablet, but nothing removes Tom's data from the account. C03's reply is "twins in the same class get the copy", but this is any two classmates.
- C03 also promises "anything uploaded before the student knows which account it goes to" must never happen.
- **Smallest fix:** ask whenever both sides hold personal content (events, tasks, notes). Without such content on the device, no question.

**C03-2. Uploading old data at sign-in beats a text really typed.** (Section 3 point 1, and 2.3. OBSERVED, transcription.)

1. Monday: the phone, offline, gets a note on "Algèbre". The account has no note there.
2. Tuesday: an old phone signs in and fills the empty field with last year's note.
3. Wednesday: the phone finds the network.

- The design never says which time the uploaded data carries. X05's backfill stamps the moment of the upload, which is Tuesday. Then the stored value is unseen, from another device, and "typed later": Monday's real note loses to last year's note.
- **Harm:** a typed text is lost, exactly what the rule was made to prevent. Arrival order gets this case right.
- **Smallest fix:** data sent by joining, filling or repair has `typedAt = 0`.

**C03-3. `base` is wrong after a server restore.** (4.3. OBSERVED, transcription.) The counter goes from 100 back to 80. A line typed on Monday has `base` 100. On Tuesday the laptop types a newer value, version 81. The phone arrives: 81 > 100 is false, so the phone "had seen" a value it never saw. **Monday's text wins.** Fix: the server uses `min(base, restorePoint)` for lines typed under the old epoch.

**C03-4. A wrong clock often repairs itself before the send.** (Section 3 point 1. OBSERVED, arithmetic of the formula.)
- C03 accepts only "a clock changed by hand between typing and sending". But a phone sets its clock when it finds the network, which is also when it sends. This is the ordinary way a wrong clock ends.
- Clock restarted at 1970 while offline: a text typed yesterday counts as decades old, and always loses. Clock 10 days ahead: it counts as typed now, and always wins.
- **Harm:** the wrong text wins with no visible reason. How often phones are in this state: NOT CHECKED.
- **Smallest fix:** store a monotonic reading beside the time, or treat an age above some limit as unknown and use arrival order. Both are more code for a rare case.

**C03-5. The brake brings deleted things back.** (Section 5.) Same start as C02-3: one tap deletes an event with 22 tasks while offline. C03 drops those deletes and downloads everything, so the event and its tasks **come back**. "A student who really empties the app does it again by hand: accepted", but doing it again offline fires the brake again. Fix: remove it.

**C03-6. A task deleted on purpose comes back with its event.** (4.4 step 6, and section 5 "Send".)

1. The phone, offline: the student deletes the task "Appeler Tom" of the event "Projet", then deletes "Projet".
2. The send leaves out "its tasks' deletes", because the server takes them along. So the server marks "Appeler Tom" as `deleted_with` the event, not as deleted by the student.
3. The laptop, offline since before, renamed "Projet" later than that. It arrives, and the event revives with "those tasks".

- **Harm:** "Appeler Tom" is back. Fix: keep a delete that was made before the event's delete.

**C03-7. Joining two notes breaks the limit of a note.** (2.3 and 4.2. OBSERVED.) The limit is 500 characters in the app (`SUBJECT_NOTE_MAX_LENGTH`, `mobile/src/features/subject-customization/data/types.ts:33`) and in C03. Two notes of 300 give 601. The result is refused as `too_long`, for a text the student never typed. Each further device adds its copy again. Fix: the account's note wins, the other text stays in the 30-day local copy.

**C03-8. The keys of class marks contain the calendar id.** (4.2: `uid:<calendar>:<uid>`. INFER.) When two imports merge, the calendar id of one device disappears and its keys must be rewritten everywhere, also in queues of phones that are offline. If one is missed, a class has two marks: the student shows the class again on the laptop, and the second mark still hides it. **Keys are stored data and cannot be changed later.** Fix: C02's key without the calendar id, and C02's rule "un-hiding clears them all".

**C03-9. Evidence that proves less than it says.**
- "57.6% against 0%" counts "the final value is not the last typed". That is the definition of the rule, so the rule must score 0%. It shows a correct implementation. It does not show that students are better off. C03 does say that the mix is a stress mix.
- "X05 adds the decisive reason: after an OTA rollback an old bundle still records its edits." Only true if the sync release and the release before it have the same native fingerprint. See D5.

**C03-10. Parts no student would miss in a first release:** hidden classes sent with the push registration (the server then learns what a person without an account hides), three values stored per field, the web task sheet of 300 to 400 lines, joined notes, `deleted_with`.

### 2.3 Where my design is worse: I was wrong

| Part I left out | The sequence where C01 is worse | Verdict |
| --- | --- | --- |
| **A record of the edit itself** | The phone ticks a task, then unticks it, offline. The laptop ticked it in between. C01 sees no difference from its base and sends nothing: the task stays ticked, against the last gesture (OBSERVED) | **Wrong** |
| Same | A phone is copied to a new one while an edit is unsent. The original types a newer text and sends it. The copy then sends the old one: **the older text wins**, or a deleted item returns (OBSERVED, C01 seeds 82 and 83) | **Wrong** |
| **Time of the edit** (C03) | Comparing cannot know when something was typed. So C01 can never move to "last typed", even if students complain. Installed apps make this permanent | **Wrong. The main reason to drop comparing** |
| **Memory mode on an untrusted computer** (both) | Library computer: the student closes the lid and leaves. C01 has written to IndexedDB and cleans at the next opening, so the timetable stays on the disk | **Wrong.** About 120 lines (C03's estimate) |
| **Name of the account before the first upload** (C03, variant A) | The phone uses Google. On the iPad, which already has the timetable, the student picks Apple with a hidden address. C01 fills a second, empty account in silence, and the two devices never meet | **Wrong** |
| **Local copy before joining** (both) | On the sister's tablet Théo picks "Garder seulement les données du compte". In C01 her data is erased | **Wrong.** Take C03's copy, which never touches the account |
| **Web session of 90 days** (C03) | C01 gives 30 days: the laptop asks to sign in again after each holiday | **Wrong** |
| **News at every return to the app** (C03 2.4) | A task typed on the laptop is not on the phone one minute later | **Wrong.** At most every 30 seconds |
| **Several restores** (C02) | A phone sleeps through two server restores. C01 knows only the last point | **Wrong**, and the fix is a small list |
| **Cursor** (both) | Every change downloads the whole account: 36 KB against 0.3 KB for a full account | Not harmful, but with a queue a cursor costs little. Take it |

**Right to leave out:** `soft`, brake, joined notes, stamps per field, undo that edits the account, server filter for hidden classes, dot on Settings. I found no sequence where a student is worse off without them that is not covered by something smaller. C02's weekly full download is useful as a beta diagnostic, not as a permanent feature.

### 2.4 The direct question: base plus comparing, queue of names, or queue of values

**Answer: none of the three as written. Use a queue of names where each entry gets a random id when the edit is made.** If only the three are allowed: X01's queue of values, then C02's names, then mine. X01's is the only one of the three that is proven on real databases.

How it works:
- A row holds: id, record, list of field **names** (or "delete"), the ids of older unsent rows it replaced (`also`), and later `at` and `base`.
- The values are read from the local record when sending. A new edit of the same field replaces the unsent row and takes a **new** id.
- A creation is one row with a **fixed** list of names. A delete drops the record's unsent rows and carries their ids.
- The server remembers the ids, also those in `also`, with the result. A repeated or copied entry gives the first result again.
- So these are not needed: frozen batch, `sent` mark, install id, `soft` for copies, old values in the queue.
- Size against X01's client: about 30 lines more and 10 fewer, and about 10 more on the server.

**What I ran** (OBSERVED; X01's generator and judge, real SQLite and Postgres 14, in my own folder; this is not a repeat of X06, which tests the three existing options):

| Run | Random scripts | Actions | Failures |
| --- | --- | --- | --- |
| Without server restore, everything else included | 8,000 | 193,502 | 0 |
| Everything, restores included | 6,100 | 145,939 | 0 |
| Without restores and without texts above the limit | 4,800 | 115,657 | 0, but see the first note |
| X01's 11 hand-written scripts | 11 | | 0 |

These rows are the clean runs. The failures I saw, all of them:
- **One failure that did not repeat.** Seed 932, script 519 broke the property P3 in a run under load. Two full reruns passed. INFER: X01's judge read the server twice at the same moment. I made these reads one after another in my copy. Not proven.
- **Two scripts fail in X01's own client too** (seeds 944 and 952): edit, delete, sign out with "keep" before sending. The judge expects something no design promises.
- **One real weakness** (seed 953): the student types a valid title, unsent, then a title above the limit. Names send only the last value, which is refused, so the valid one never reaches the account. A queue of values sends both. Limits in the forms remove this case. I did not run X01 on this seed.
- My first patch also had a bug with corrected refused creations. I fixed it before the runs in the table.

**Copied phone, written by hand** (OBSERVED):

| Case | Values (X01) | Names with ids | Names, ids without `also` | Comparing (C01) |
| --- | --- | --- | --- | --- |
| Copy sends after the original typed something newer | Newer stays | Newer stays | **Older wins** | **Older wins** |
| New event, unsent, deleted on the original; the copy sends | Stays deleted | Stays deleted | **Comes back** | **Comes back** |
| Ticked and unticked, other device ticked meanwhile | Last gesture kept | Kept | Kept | **Lost** |

Random search did **not** find the missing `also` in 5,000 scripts. Only the hand-written cases did. They must be in the final test suite.
Bugs planted on purpose: a new id at each retry is found at once (11 of 11 scripts). "Pull overwrites an unsent field" is found after 7 random scripts. "An accepted entry is forgotten" is found by one hand-written script, and not by 919 random ones.

**Why names and not values:** the queue cannot send a value that the student no longer sees on the screen, triggers can stay dumb (one insert, no JSON), and refused text stays in one place. **Why ids and not C02's batch:** the id belongs to the edit, so lost answers, copied phones and old batches are one single case.

**What would settle it:**
1. X06's run with this fourth option added, same seeds for all four.
2. The three copied-phone scripts above, plus C02-2 and C02-4, run against each option.
3. Append-only triggers with `randomblob` in the real app with expo-sqlite. NOT CHECKED by me. My version used repository code in the simulator.
4. **I change my mind** if names with ids fail any script without a restore that X01's values pass, other than the over-limit text. Then take X01's queue of values as it is.

## 3. Attacks that failed

On C02 (by reading its rules step by step):
- Answer lost, app killed, same batch sent twice: the first result is repeated with current records.
- Edit during a send: `sent` protects the second row.
- Two answers in the wrong order: a late answer is thrown away.
- Merge interrupted halfway: the stage table survives and the merge runs again.
- A batch across a server restore: rows go back to unsent, still hard.
- A batch older than the server's memory: `forgotten` catches it.
- Calendar relabelling after a merge: one transaction, and changes to the old key reach the survivor.
- **Runtime cut with `fingerprint.config.js`** (C02 marks it "not proven"): it holds. OBSERVED in source for SDK 58, not run: the options loader reads this file including `extraSources`, and expo-updates' runtime policy calls the same function.
  Sources, read 2026-12-23: `https://raw.githubusercontent.com/expo/expo/sdk-58/packages/%40expo/fingerprint/src/Options.ts` and `https://raw.githubusercontent.com/expo/expo/sdk-58/packages/expo-updates/utils/src/createFingerprintAsync.ts`.

On C03:
- The winner rule with honest clocks: always equal to "last typed". I found no counter-example.
- A clock with a constant error: no effect, as claimed.
- Edits on one device in the wrong order: the "same device" line protects them.
- The losing device keeps showing its own value: "a trap to test" returns the current record.
- Memory mode on a library computer: nothing on disk.
- Shared tablet with a **different** timetable: variant C shows both names, and the copy brings hers back.

On both:
- Account deletion while another phone still syncs: the fence holds.
- An old app deletes a shared calendar: becomes a delayed request.

## 4. The disputes

| # | My answer | Strongest case for the other side | Sure |
| --- | --- | --- | --- |
| **D1** Winner on one field | **Arrival order now. Send the age of the edit and `base` from day one.** C03's rule is sound with honest clocks but needs three repairs (C03-2, 3, 4), and nobody has run it on real databases. The server can count how often the other rule would choose differently, from the record's version and update time, and switch later without a new app. Hybrid logical clocks add nothing here: one server already gives the order, and such a clock still starts from the phone's clock | Monday to Friday in C03 2.5: an old offline title replaces a newer one days later. It is real, visible and hard to explain. The invented students of S01 expect "last typed" | 80% |
| **D2** Delete against a later edit | **Delete wins.** The device whose typed text is thrown away offers it back in one line. Content is kept 30 days, so this can become "revive" later on the server | Deleting again is one tap, retyping is not possible. In S03, 6 of 8 invented students want the edit to survive. C03-6 shows that revival has its own surprises | 70% |
| **D3** Signed-in web | **C03's split:** local queue on the student's own computer, memory only elsewhere, box unticked. X03 measured online-only as more code (350 to 580 lines against 230 to 370) | Online-only makes "saved" always mean saved. Safari may delete an unsent edit after 7 days | 85% |
| **D4** Question at first sign-in | **Ask when both sides hold personal content and this device was not last used with this account.** No exception for the same feed (C03-1). Also show the sign-in method and address before the first upload into an **empty** account. An empty device gets no question | Most people with data on both sides are one person with an old phone, and a question with one sensible answer teaches people to tap without reading | 75% |
| **D5** Capture on mobile | **Dumb append-only triggers, plus a deliberate runtime cut at the sync release. Then no brake.** The rollback argument **does not decide it**: with `policy: "fingerprint"` (`mobile/app.config.ts:189`) and the cut, a bundle without sync cannot reach a build with sync. The better reason is C02's: a forgotten write path in repositories loses edits in silence | SQL that nobody reads, and a wipe by our own bug becomes real deletes. Repositories with a test that compares snapshots cost the same (850 against 843 lines, X05). I would accept them | 65% |
| **D6** Server storage | **One generic table,** plus one real table for the link to school calendars. All three designs agree | Typed tables give constraints and readable SQL for support | 90% |
| **D7** Before accounts | **Must ship first:** delayed calendar delete before #706 reaches production; native parts and version header in v4.0; class description with resolver and orphans; marks as rows; trimmed ids; limits in forms; refresh on return; web parity (owner's constraint). **Scope creep:** push filter for hidden classes, web task sheet in the first release, activity position, any export screen | The task sheet: tasks that can only be found by opening each class are hard to use. Useful, but last and easy to cut | 75% |
| **D8** Over-engineered | **Yes, these:** `soft` and the phases that serve it; the brake; undo that edits the account; permanent weekly full download; three values per field; joined notes; `deleted_with`; from my own design, the whole-account download that exists only to avoid a cursor | Each protects from a real, rare case. A bug in sync is seen by the student as lost work, and trust does not come back | 80% |

On D1, the exact thing to send: per change, `ageMs` (send time minus typed time, both from the phone) and `base` with its epoch. For data sent by joining or repair: no age, and a mark that says so. Without this mark, a later switch would have the hole C03-2.

## 5. What I would take into one final design

**From C02**
- The state "signed out, kept": edits recorded, deletes not.
- A stage table for the first download, so that an interrupted merge changes nothing.
- Mark key without the calendar id, and "un-hiding clears them all".
- A separate `sync_key` for calendars, so that the local calendar id stays as it is.
- Checks of text before any SQL (NUL, broken characters), a bad field refused alone.
- The runtime cut, and its reason for triggers.
- The list of restore points.

**From C03**
- Variant A: method and address shown before anything is uploaded to an empty account.
- Variant C with names and numbers, without variant B's exception.
- The local copy for 30 days that never touches the account.
- The unticked box and memory mode on the web, 90 days on the student's own computer.
- News at every return to the app, at most every 30 seconds, and a focused text field never replaced.
- "Always return the current record for a change that was not applied."
- `at` and `base` from day one.

**From X01:** the server rules, the epoch, the simulator with planted bugs and hand-written scripts on every pull request.

**From C01:** few states, no brake, no weekly job, the offer to bring back text thrown away by a delete, absent against null, and a delete that only shortens the life of a school calendar.

**The result in one line:** X01's server, a queue of names with ids, C03's screens, C02's keys and order of rollout.

## 6. What I did not check

- C02 and C03 have no code. My attacks run their written rules or read them. A good implementer might close some holes without noticing.
- Names with ids has not run with real triggers, expo-sqlite, Dexie or a real phone.
- The failure of seed 932 that did not repeat. My explanation is INFER.
- X01 on seed 953, so the claim that values pass that script is INFER from its rules.
- How often phone clocks are wrong offline, how often two classmates share a device, and how many events have more than 20 tasks.
- Whether a monotonic clock is available to a trigger or cheap in the app.
- The fingerprint file was read in Expo's source. I did not compute a fingerprint with and without the line. C02's 10-minute check is still needed.
- C03's quote of the Android guide, and C03's own 20,000 histories, which it did not save.
- C04, X06, and the other attack reports.
- Prices, laws and store rules in either design.
