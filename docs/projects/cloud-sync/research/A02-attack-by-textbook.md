# A02. Attack on C01 and C03, by the author of C02

Date: 2026-12-23. Angle: correctness. Code paths refer to `origin/main` at `02f4ed27`.
Labels: **OBSERVED** (I ran it or read it), **INFER**, **NOT CHECKED**.

My scripts are in `/tmp/cloud-sync-spikes/attack-textbook/`:

| Script | What it does |
| --- | --- |
| `c01.mjs` | C01 sections 4.4 and 5.2 written out as code, in memory |
| `run-c01.mjs`, `run-c01b.mjs`, `failed-c01.mjs` | Hand-written sequences against it |
| `c03.mjs`, `directed-c03.mjs` | C03's winner rule, and hand-written sequences against it |
| `rand.mjs plain`, `clones`, `step` | 8,000 random histories per rule: no clone, one cloned phone, clocks that jump |

`c01.mjs` is my reading of C01's text, not its author's model, which is not on disk. X06 runs all clients in X01's simulator. I did not repeat that work.

---

## 1. Verdict

1. **C01's server is good. Its memory on the phone is not safe enough.** Comparing with a saved base cannot tell "the student typed this" from "the app changed how it stores this". Every new field, every old bundle and every text clean-up becomes a false edit that overwrites the other devices.
2. **C01 deletes unsent web edits by default** (S1). That must change whatever else is chosen.
3. **C01's removal notes are its best idea.** Keep them for deletes, and only for deletes.
4. **C03's winner rule is sound and I change my mind.** C02 chose arrival order. C03's rule was wrong in 0 of 16,000 random histories with steady clocks, and in 2.5% of 8,000 where clocks jump. Arrival order was wrong in 48% to 59%.
5. **The rule has three holes** (T2, T6, T7). Each needs one line. The worst one: a value nobody typed gets the time "now" and beats a real edit.
6. **C03's rule makes four of my own rules useless:** install marker, "soft" writes, list of restore points, forgotten batches. I drop all four (section 5.2).
7. **C03's server filter for hidden classes can silence an alert for a visible class** (T1). Remove it from this project.
8. **C03's "no question when the timetables match" puts a classmate's private events in the wrong account** (T3).
9. **Two holes are in all three designs, mine included:** an edit form that is open while a sync runs (S3), and a 30-day calendar delay that is shorter than a summer (S9).
10. No sequence leaves two devices different for ever under C03. Under C01 I found two that last until another device changes something (S5, S6).

---

## 2. Attacks that succeeded, worst first

### 2.1 Against C01

**S1. The web deletes edits that were never sent.** INFER, from C01 3.3 and 6.

1. Léa signs in on her own laptop. The box "Rester connecté" is unticked, as it is by default.
2. In the train, no network, she adds three tasks. The page says "Enregistré dans ce navigateur, pas encore envoyé".
3. She closes the browser. The session ends with it.
4. At home she opens the page. C01: "the next opening without a session **deletes the account database**".

*Harm:* three tasks gone, no message, after a line that said "enregistré". On a library computer the opposite is also true: the data stays on the disk until somebody opens the page again.
*Smallest fix:* C03's and C02's answer. Box unticked: memory only, and the browser warns before closing.

**S2. A new field is erased, or goes back, for the whole account.** OBSERVED, `run-c01b.mjs` A2 and A3.

*Version a, a default value.* C01 3.12 says the app "asks once for the whole account" after an update.

1. The web has a new field, "reminder". The student sets it to "1 day" on ten events.
2. The phone updates. The migration adds the column with the default `none`.
3. The base has no such field, so `none` looks like something the student typed. The phone sends it ten times.

*Harm:* all ten reminders are erased everywhere. The result is the same if the phone downloads first, because "my value if it differs from settled" keeps `none`.

*Version b, an old bundle runs once.*

1. The phone has "reminder = 1 h", stored everywhere.
2. An older bundle runs one sync. It saves "known fields only", so the base loses the field. The row keeps `1 h`.
3. On the web the student sets "1 day".
4. The new bundle returns. `1 h` is in the row and not in the base, so it is sent as a new edit.

*Harm:* every value changed since then goes back to the old one. Nobody has to press a button for this: Expo returns to the previous update when a new one crashes early (X05 section 6). On the web, INFER, a tab left open for weeks does the same on the shared database.
*Smallest fix:* the base records which fields it knew. A field it did not know takes the server's value if there is one.
*Names-only list:* not affected. OBSERVED in SQLite 3.37: `ADD COLUMN ... DEFAULT` fires no trigger. A backfill `UPDATE` does, so X05's rule "drop the triggers before a migration" stays needed.

**S3. The edit form puts the old title back.** OBSERVED in the model (A6) and in the code. **C02 and C03 have it too.**

1. The phone has "Oral" open in the edit form.
2. The tablet renames it "Oral reporté". The phone comes back to the front and syncs. The row under the form is now "Oral reporté". The form still shows "Oral".
3. The student changes only the room and saves.
4. The form writes every field from its opening values: `personal-event-editor.tsx:91` takes them once, `form/build.ts` returns all of them, and `repository.ts` writes the whole row.

*Harm:* "Oral reporté" becomes "Oral" on all devices. C01 3.10 calls this "Impossible: equal values are not a change". It is false as soon as a sync lands while the form is open. Triggers record it too, because the row really changes.
*Smallest fix, for every design:* on save, compare with the values the form **opened** with, and write only the fields that differ.

**S4. Deleting one of two identical calendars deletes both, everywhere.** OBSERVED, A4.

1. The tablet's timetable is in the account as `c8`. The phone has its own import of the same feed, `c7`.
2. Sign-in, "Tout réunir". Request 1 downloads `c8`. Request 2 would send `c7`, but the network drops.
3. The phone shows the same timetable twice. The student removes one of them, `c8`.
4. The next batch is `create c7`, then `delete c8`, because `plan` lists rows first and notes second. The server merges `c7` into `c8`, then deletes `c8`.

*Harm:* no timetable left on any device. *Smallest fix:* put deletes first in the batch. Better, C03's order: compare feeds before joining, so that two copies never appear.

**S5. A lost answer to a merge leaves a double timetable.** OBSERVED, A8.

`recent_batches` stores `{id, refused}`. It stores no merges and does not remember that "not everything was applied as sent". The retry finds a known id, the counter has not moved, and the answer is `records: null`, which means "exactly your base plus your batch". The phone then believes that `c7` is in the account.

*Harm:* two copies of the timetable on the phone, still there after 20 more syncs, until another device changes something. *Smallest fix:* a repeated batch always gets the whole account, and its merges are stored with its refusals.

**S6. After a declared restore, a phone can believe that all is well.** OBSERVED, A7.

Step 2 of 4.4 answers "same version, nothing new" without looking at the epoch.

1. The phone has "Dentiste", version 2. The server goes back to version 1, with a new epoch.
2. The tablet makes one edit. The server is at version 2 again.
3. The phone asks with version 2 and gets "nothing new", plus the new epoch. Its base still contains "Dentiste", so it never sends it again.
4. At the next change elsewhere the phone gets the whole account. "Dentiste" is missing, the epoch is the same, so the phone deletes it.

*Harm:* the event is lost for good, although the phone had it and the runbook was followed. *Smallest fix:* compare the epoch in step 2.

**S7. An old value wins after 100 batches.** OBSERVED, A5.

1. The phone renames an event "Oral jeudi". The server accepts it, the answer is lost, the phone goes in a pocket.
2. On the laptop the student renames it "Oral vendredi", then works through the evening: 100 small edits, each its own batch, 2 seconds after the change.
3. The phone sends the same batch again. Its id has left the list of 100, so it is applied again.

*Harm:* "Oral jeudi" is back. C01 lists exactly this harm as the reason to keep a memory of batches. *Smallest fix:* keep ids by age (90 days), not by number. With C03's rule the replay loses even without memory (OBSERVED, `directed-c03.mjs` D4).

**S8. A text that is cleaned when it is sent never settles.** OBSERVED, A1. Rare.

C01 3.13: the client "normalises to NFC when it builds a batch". The row keeps its original text, and the comparison uses the row.

1. A title holds a decomposed accent, for example pasted from a PDF. The phone sends the clean form, and the base stores the clean form.
2. Row and base differ, so the phone sends the title again at every sync. 50 idle syncs raised the account version by 50, and each one makes every other device download everything.
3. The tablet renames the event. The phone still sees "my own edit" and sends the old title.

*Harm:* the title can never be changed from another device. NUL characters and broken emoji do the same.
How often: OBSERVED, no decomposed accent in the 209 `.ics` files of 10 of X02's repositories (latest versions). The comment in `normalize.ts:1-5` says feeds do produce them. Pasted text is the other source.
*The real cost:* C01 adds a rule that it never writes down: *for every field, what I write and then read back must be identical to what the server returned, in every version, for ever*. A second trap of the same kind: `jsonb` "does not preserve the order of object keys" ([PostgreSQL](https://www.postgresql.org/docs/14/datatype-json.html), read 2026-12-23). If `time` or `class` were compared as JSON text, every event would loop. C01's server was in memory, so its runs could not show it.

**S9. Thirty days is shorter than a summer. In all three designs.** INFER.

1. Tom has the same calendar on a phone and, from an old backup, on a tablet. No account.
2. In June he removes it on the tablet. Nobody opens the app during the holidays (three to four months, R08 section 3).
3. In July the server deletes the row.

*Harm:* in September the calendar on his phone is dead, and he must import it again. *Smallest fix:* 120 days instead of 30. It is one constant, and one number in the privacy text.
C01's trick with the last access date also mixes two facts in one column, and the same date decides what the server refreshes (`calendar.repository.ts:80-95`, 14 days). Today that costs nothing, because the refresh job is switched off (V01 section 2). It would stop change alerts for the other holder on the day it is switched on. C03's separate column costs one migration and has no such link.

**S10. Undo makes a copy, and tells a lie on the other device.** OBSERVED for the data (A9), INFER for the message.

1. The tablet, offline, adds the address to "Dentiste".
2. On the phone the student deletes "Dentiste" by mistake and taps [Annuler] at once. C01 creates it again under a **new id**.
3. The tablet connects. Its event is deleted, its address is dropped, and the line says "« Dentiste » a été supprimé sur un autre appareil. [Restaurer]", next to the copy that is on the screen.

*Harm:* the address is not in the event. Tapping [Restaurer] gives two events.
*Smallest fix, also for C02:* a removal note is not sent while the Undo bar is on the screen. Undo removes the note and puts the same row back.
One more gap here: `rememberLostText(key)` in 5.2 runs for every remote delete, and by then the student's text is already part of `settled`. The test must be "was there an edit in this batch or still waiting?". C01 says it did not model this line, and that line is what makes "delete wins" acceptable.

### 2.2 Against C03

**T1. A hidden class silences the alert of another, visible class.** INFER. Each step rests on something OBSERVED.

C03 2.14 filters alerts on the server with a list of hidden uids and titles, as a separate test.

1. The student hides one session, TD of 12 October. The phone sends its uid.
2. The school removes the first session of the activity. "Every later UID moved to the following week's class" (X02 4.2, seen in 10 of 222 real activity edits).
3. The hidden uid now names the session of 19 October. On the phone this session is visible, because the resolver checks title and time.
4. The session of 19 October changes room. The server sees the hidden uid and drops the alert.

*Harm:* the student goes to the wrong room. A missing alert is worse than an extra one. *Smallest fix:* leave the filter out. It is about 200 lines, one privacy sentence, and it sends data about people without an account. If it stays, both uid and title must match.

**T2. A note from last year beats the note typed yesterday.** OBSERVED, `directed-c03.mjs` D5 and D6.

1. The account has never had a note for "Algèbre".
2. Monday, the phone is offline. The student types "Contrôle le 12, ch. 3 à 5".
3. Tuesday, the student signs in on an old tablet with the same timetable. No question is asked (variant B). The tablet fills the empty note with "Salle B12", from last year. The trigger stamps it "typed Tuesday".
4. Wednesday, the phone connects. Tuesday is later than Monday, so the answer is `older`.

*Harm:* the new note disappears with no message. **Arrival order keeps it.** C03 section 12 says it would drop its rule for such a case.
*Smallest fix:* a value that nobody typed now is sent with `at: 0`. OBSERVED: the note is then kept. The same line repairs values sent again after a server restore.

**T3. Two people, one timetable, no question.** INFER.

1. Two students of the same group share the same feed. Tom signs in on Léa's tablet to check something, or on the tablet of a shared flat.
2. Every calendar on it is also in Tom's account. Variant B: nothing is asked.
3. Léa's 14 personal events, her notes and her tasks join Tom's account and appear on his phone.

*Harm:* private data in another person's account. The undo "never touches the account" (C03 2.3), so it does not take them back. C03 calls this case "twins in the same class". It is any two classmates.
*Smallest fix:* skip the question only when the device has nothing personal to add. See D4.

**T4. The brake throws away real deletes, and does it again.** INFER, from C03 section 5.

1. The session has ended. For three weeks the student cleans up on the phone: 25 old events out of 45 records.
2. The student signs in again. The queue holds more than 20 deletes and more than half of the records. "Drop those deletes and download everything."
3. All 25 events come back. The student deletes them again in the train. The brake drops them again.

*Smallest fix:* C01's removal notes. A wiped table then sends nothing, so there is nothing to brake.

**T5. A revived calendar can block a phone for good.** INFER.

1. The laptop removes the calendar TD2, then imports the same feed again. The feed key now belongs to the new record.
2. The phone, offline, had renamed the old TD2 after that. `name` is a field that revives.
3. The server revives the old record and must link it again. `UNIQUE (user_id, source_key)` refuses. Step 7 of 4.4 describes the merge for a calendar that is created, not for one that is revived.
4. The whole transaction fails. The batch is frozen, so the phone sends the same bytes for ever.

*Smallest fix:* calendars never revive.

**T6. After a restore, an older edit counts as "already seen".** OBSERVED, D3.

`base` is a counter value from before the restore. The phone typed on Monday at 08:00 with `base` 412. The server goes back to 400. The laptop types at 14:00 and gets version 401. The phone's 412 is higher, so its older edit wins. *Smallest fix:* when the epoch changes, `base = min(base, restore point)`.

**T7. A stamp can go backwards.** OBSERVED, D2.

An edit that wins because its device had seen the stored value may carry an earlier time, after a clock change. A third device can then beat it with an edit that is older than both. *Smallest fix:* new stamp = the later of its own time and "stored time + 1 ms". This is the useful half of a hybrid logical clock.

**T8. Notes pile up at each join.** INFER. "Both, one under the other" has no check for a text that is already there. Two devices restored from one backup join one after the other: "N2, N1", then "N2, N1, N1". Joining again after "comme avant" adds one more. *Smallest fix:* skip a note that the account's note already contains.

**T9. One task comes back without its event.** INFER. The laptop deletes "Voyage" with five tasks. The phone, offline, then edits the text of one task. That task revives, the event does not. The student finds one lonely task in "Tâches sans cours", from an event that was deleted on purpose.

---

## 3. Attacks that failed

**C01**
- Tables emptied by accident: 30 records on the server, 30 back on the phone. OBSERVED.
- A phone that returns after 300 versions and a delete: correct in one answer, with no deletion marker. OBSERVED. The whole-account answer is robust for long absences.
- Declared restore with two phones ahead, one having deleted an item: both healed, the delete was repeated. OBSERVED.
- An account created after the backup, then a restore: the phone rebuilds it. OBSERVED.
- Lost answer on a delete: the note is cleared, nothing loops. OBSERVED.
- A stale removal note that kills a calendar added again under the same id: not reachable. The import by token exists only in the development variant (`add-from-token.ts:7-21`), and a normal import makes a new id.
- A stale note after joining another account: dropped, as C01 says.
- The old last access date against a refresh that runs at the same moment: the purge checks it again before it deletes (`data-retention.repository.ts:14-42`). OBSERVED in code.
- One mark for one uid in two calendars: the phone already keeps one row per uid (`calendar/data/sync/repository.ts:85-100`). OBSERVED.

**C03's rule**
- A clock wrong by up to one hour, all the time: 0 wrong in 8,000 histories. OBSERVED.
- Reboot: harmless. The rule uses wall-clock differences, not time since start. INFER.
- Replay of a very old batch after its id was purged: it loses, as it should. OBSERVED.
- A cloned phone with a new device id: 0 wrong in 8,000. OBSERVED. With the **same** device id: 13% wrong.
- Devices that end different: 0 in all 144,000 runs (6 rules, 3 mixes). OBSERVED.
- Changing the clock between typing and sending: 2.5% wrong in a mix that does it often. Arrival order has 49% in the same mix. C03 accepts it, and so do I.
- "Keep", then return: C03 had already found and fixed the old cursor.

**What still fools C03's rule:** a phone moved to new hardware with an unsent edit. `at` comes from the old phone's clock and `sentAt` from the new one's. With automatic time the error is seconds.

---

## 4. Disputes

| # | My answer | Strongest case for the other side | Sure |
| --- | --- | --- | --- |
| D1 | **Last typed**, with the repairs of T2, T6 and T7. Not a full hybrid clock: it trusts each phone's clock, while the elapsed time removes any constant error | Arrival order is tested by X01, used by Figma and Todoist, and needs no time at all. The case that hurts is rare. X01's variant 3 shows how a badly made time rule loses edits | 75% |
| D2 | **Delete wins**, and the losing device offers the text back. Content kept 30 days | Six of eight invented students in S03 expect the later edit to survive. Undo under the same id comes free. With D1 the server knows which came last | 65% |
| D3 | **The split.** Own computer: local queue. Elsewhere: memory only | One store instead of two, and "saved" would always mean the same thing. X03: online-only is worth it if most people leave the box unticked | 90% |
| D4 | **Ask when the device would add something personal to an account that is not empty, or when the data is another account's.** Same timetable and nothing personal: no question. Empty account: no question, but show method and address with a link "Utiliser un autre compte" | C03: a question with one sensible answer teaches people to tap without reading | 65% |
| D5 | **Triggers for adding and editing, removal notes for deleting** | Notes and triggers are two mechanisms instead of one. SQL that nobody reads. Repositories are simpler to test | 75% |
| D6 | **One generic table** | Typed columns let the database refuse bad data, and support can read them | 95% |
| D7, D8 | Below | | 80% |

**D1, if the planner prefers arrival order now.** "Send `at` and `base` from day one" is right, but it is not enough. The server must also **store** the time of each field from day one, or the first weeks after the switch have nothing to compare with. The client must already send `at: 0` for values nobody typed. Once all that exists, using it is one comparison. So the cheap choice saves about ten lines.

C01's phone memory cannot do this: a comparison finds *what* changed, never *when*. Choosing C01's base therefore closes D1 for good.

**D2, what to keep open.** The server alone decides. Clients must only accept that a deleted id may come back alive in an answer. Then D2 can change later without a new app.

**D5, the rollback argument, checked.**

- OBSERVED: the runtime version is a fingerprint (`mobile/app.config.ts:189`), and there is no `fingerprint.config.js`. R11 5.2 says the app version is not part of it.
- C01 is right on one point: if the first sync release has new native parts, no bundle *without* sync can reach a phone that has an account. X05's reason is then weak.
- But an **older bundle with sync** can arrive, even by itself after a crash. That is what breaks the base (S2b). It does not break a list of names.
- So triggers win for another reason. A forgotten write path cannot lose an edit, and a change made by the app itself is not mistaken for typing.

**D7. Before accounts, for everyone:**

| Must ship first | Why |
| --- | --- |
| Delayed calendar delete, before #706 reaches production | After that, installed apps depend on the meaning |
| Class snapshot, resolver, tasks without a class, marks in tables | They change what is stored, so they need time alone |
| Forms write only what the student changed (S3) | Small, and wrong in every design |
| Text limits in forms, one trim of old ids | Otherwise the first upload is refused |
| Web store and parity | Asked by the owner |
| Refresh on return to the app | Cheap, visible |

Not for this project: the server filter for hidden classes (T1), and quick add on the web. The small web task sheet is useful but belongs to parity. It should not block accounts.

**D8. What the owner would call too much:**

| Design | Remove | What a student loses |
| --- | --- | --- |
| C01 | Nothing important. It is the leanest | |
| C03 | Hidden-class filter, brake, device id, revival (`deleted_with`, "revives" per field, new calendar link), note stacking, the mail before deletion after 2 years | One line of comfort in rare cases |
| C02 (mine) | Install marker, soft writes, list of restore points, forgotten batches, brake with a question, undo that also cleans the account | Nothing I can name |

---

## 5. One final design

### 5.1 What I would take

| Part | From | Detail |
| --- | --- | --- |
| Server | All four agree | One counter per account under a lock, merge by field, one generic table, one endpoint, epoch and **one** restore point |
| Phone memory for edits | C02, C03, X05 | Triggers write **names** of changed fields, with `at` and `base`. Values are read when the batch is frozen |
| Phone memory for deletes | **C01** | A removal note written by the three delete functions, held back while Undo is on the screen. A wiped table, a reset or an old bundle then sends no delete |
| Repair | New, small | Each answer carries the number of live records. A device with nothing waiting and another number downloads everything once. This replaces C01's whole-account answer as the safety net, for one integer. **Not modelled** |
| Winner | **C03**, repaired | Below |
| Batch | C01, C02, C03 | One frozen batch with an id. Refusals **and** merges are kept 90 days |
| Delete against edit | C01 | Delete wins, one line offers the text back |
| First sign-in | C03's order | Download aside, compare feeds, then decide, then join in one transaction. Question as in D4. A local copy for 30 days, which never touches the account |
| Web | C03, C02 | The split |
| Class mark key | **C01** | The uid alone. C03 puts the calendar in the key, so each calendar merge must rename marks, also inside a batch that is already frozen |
| Calendar delay | C03's column | 120 days |
| Measure | C03 | Count of `older` answers |

```ts
// On the server, for each field of each change
let typed = change.at === 0 ? 0 : Math.min(now, now - (request.sentAt - change.at))
if (stored && stored.version > change.base && stored.typed > typed) return older(currentRecord)
if (stored) typed = Math.max(typed, stored.typed + 1)
save({ value, typed, version: ++account.version })

// On the device
// 1. A value nobody typed now (join, sent again after a restore) has at = 0.
// 2. When a change is accepted as version v, a newer waiting line for the same field gets base = max(base, v).
// 3. When the epoch changes, every waiting line gets base = min(base, restorePoint).
```

Rule 2 replaces C03's "same device" test. OBSERVED: without either, a slow upload of "A" beats a "B" typed one second later on the same phone. With either, "B" stays. But the "same device" test needs a device id that no clone shares, so it needs an install marker. Rule 2 needs neither.

### 5.2 Which of my own rules I drop

| My rule (C02) | Drop? | Why |
| --- | --- | --- |
| **Install marker** | **Yes** | It existed to stop a restored copy from sending old values. With `at` and `base` those values lose by themselves: 8,000 histories with cloned phones, no marker, no device id, 0 wrong. The sign-in does not travel in a backup, so the copy is paused anyway |
| **"Soft" writes** | **Yes** | They meant "apply only if nobody wrote since". That is what `base` and `at: 0` say, in the same comparison as every other change |
| **List of restore points** | **Yes** | It helps only a device that slept through two restores. One number is enough. X01 and C01 accept this loss, and so do I |
| **Forgotten batches** | **Yes** | A replay after the memory is purged loses to anything newer. OBSERVED with no batch memory at all: 0 wrong with steady clocks, 2.9% against 2.4% when clocks jump |
| Names-only list and frozen batch | **Keep** | S2 and S8 cannot happen |
| Full download never deletes on absence | **Keep** | Deletion markers cost about 100 bytes, and a wrong answer then removes nothing |
| Staging area at first sign-in | **Keep** | S4 cannot happen |

**If D1 goes to arrival order, I still drop the four.** The replacement is then X01's: a random id for each waiting line, made when the student edits and remembered for 180 days. A clone repeats the same ids. X01 tested it.

### 5.3 What cannot be changed after release

`at`, `base` and `sentAt` in the request. `at: 0` for values nobody typed. The time stored per field. Record kinds and keys, with the class mark key above all. `null` for cleared against absent for never set. Epoch and restore point. "A deleted id may come back". The login address.

What the phone remembers is local, so an app update can still change it.

---

## 6. What I did not check

- Nothing ran on a phone, in a browser, on SQLite with Drizzle, or on real Postgres. My models are in memory: one account for C01, one record with two fields for C03.
- The final design of section 5 was never run as a whole. I ran the winner rule and its repairs. I did not run removal notes together with triggers, or the count of live records. **X01's simulator must run both before anybody builds them.**
- My shares (48%, 2.5%, 13%) compare rules in a hostile mix. They say nothing about how often this happens to students.
- My random generator never types while a request is on its way. Only hand-written case D1 covers that.
- S1, S9, T1, T3, T4, T5, T8 and T9 come from reading. I did not run them.
- C01's author may have a model that differs from its text. S5, S6 and S8 are attacks on the text.
- I did not trace what triggers a change alert while the server's refresh job is off (V01 section 2). T1 needs an alert to exist.
- I did not read the reports of the other attackers, and X06 had no result when I finished.
- Sign-in, Keycloak and store rules were not my angle. I read those parts and attacked nothing there.
