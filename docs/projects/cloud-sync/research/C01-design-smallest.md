# C01. Design: the smallest thing that is truly seamless

Date: 2026-12-23. Code read at `02f4ed27` (`origin/main`). Stance: every table, endpoint, state, screen and job must earn its place.
Labels: **OBSERVED** (I ran it or read the code), **INFERRED** (reasoned from that), **NOT CHECKED**. Reports are cited by id and section.
X01 landed at the end. I read it in full and changed the design where it mattered. I also ran my own model inside its simulator and against its hand-written scripts (section 10).

---

## 1. The design in 15 lines

1. The phone and the web keep their normal tables. Beside them sits **one saved copy of what the account last looked like**, called the base.
2. To find edits, the client **compares its tables with the base at send time**. No edit queue, no triggers, no change stamps, no flags on rows.
3. One thing cannot be found by comparing: a deletion by the student. The three delete functions therefore write a **removal note**. A row that is missing without a note is put back.
4. **One endpoint**, `POST /v1/sync`: "here is the version I have, here are my changed fields". The answer is "exactly what you expect" or the **whole account**.
5. The whole account is 12 KB compressed for a typical student (202 records, R01), 36 KB for a full one (865 records, X01) and 75 KB for a heavy one (1,339, R01). So there is no cursor, no paging and no tombstone download.
6. **Two server tables**: `account` and `sync_record`. One lock per account orders everything.
7. The server merges **per field**, in the order changes arrive. Start and end of an event are one field.
8. A deletion is final and beats an edit. If that throws away text the student typed, that device offers it back in one line.
9. Five kinds of record: calendar, subject, class mark, personal event, task. Subjects and class marks are never deleted, only emptied.
10. The web uses the **same client code** as the phone, signed in or not. It is not online-only, because online-only would be more code here.
11. First sign-in: the account wins on a field both sides have, everything else is added, nothing is deleted. One question, only when both sides hold data.
12. A server restore is announced by two values, `epoch` and `restored`. Phones then send again what the server forgot.
13. Session: 365 days unused on a phone. When it ends, everything keeps working, edits wait, and one quiet line says so.
14. "Remove calendar" never destroys a school calendar somebody still uses: the server only shortens its life to 30 days.
15. Removed on purpose: device list, trash screen, edit history, conflict screens, delta download, mass-delete brake, change triggers, background sync.

### What was cut, what it costs a student, and where I stopped

| Simplification | What a student loses in a concrete case | Verdict |
| --- | --- | --- |
| Whole account instead of changes since a cursor | A full phone downloads 36 KB when another device changed one thing, against 0.3 KB in X01's protocol. If that happens 100 times a month: 3.6 MB | **Cut the cursor** |
| Comparing instead of recording edits | Ticks a task offline, unticks it, while the tablet ticked it: the tick stays, because the phone sees no change | **Cut the queue** |
| No device list | Cannot see which phone is signed in. Can still sign out everywhere | **Cut** |
| No trash screen | Deletes an event, misses the Undo: must write to support within 30 days | **Cut** for now |
| No background sync | Opens the laptop right after editing on a phone that lost its network: old data until the phone opens again | **Cut** |
| No duplicate detection for personal events | Typed "Dentiste" on both phone and web before signing in: sees it twice, deletes one | **Cut** |
| No edit time | A laptop closed for three weeks sends an old colour and it wins over yesterday's | **Cut**, see 3.1 |
| Online-only web | Train, no network: "cannot save" | **Refused**: it costs more code (3.3) |
| Whole-record merge | Changes the room on the phone and the title on the laptop: one of the two is silently lost. The planted bug shows after 58 scripts | **Refused** |
| Upload the whole state with a base version | X01 variant 4: every tick uploads 36 KB, one text that is too long blocks everything, a lost answer brings an old value back, deleted items return after a restore | **Refused**, but I keep its best part, the saved copy on the phone |
| No question at first sign-in | Signs in on a sister's tablet: her timetable enters the account and reaches every device (R10 X7) | **Refused**: one dialog stays |
| Delete simply wins, silently | Types a long address into an event the tablet just deleted: text gone | **Refused**: one line with Restore stays |
| No memory of handled batches | Lift, lost answer, retry: an old value overwrites a newer one from the tablet | **Refused**: 100 ids per account stay |
| Integer order for tasks | One drag touches every row of the list, and two devices mix their orders | **Refused**: fractional position stays |
| No snapshot of the class behind a hidden event or task | Hyperplanning reissues ids: 3.2% of marks fall off their class (X02) | **Refused**: snapshot stays |

---

## 2. The student's experience, moment by moment

French copy is a proposal, short on purpose. Nothing here is shown to a student who never opens the account screen.

| Moment | What happens |
| --- | --- |
| Never signs in | Nothing. One row in Settings, "Compte et synchronisation", with no badge (R07 section 5.1). The app never contacts the identity service |
| Looks at the row | A page says what an account does, where data goes, and how to delete it later. Three buttons: Apple, Google, email |
| First sign-in, empty account | Browser sheet, then back to the app. "Vos données suivent maintenant votre compte." No other step |
| New phone, empty | Signs in. Calendars appear, then classes load, then tasks. Counters wait for the calendars, so the first screen does not say "0 tâche" (R10 section 5) |
| Second device that already has data | One question with calendar names (3.5). Then the result |
| Edits a colour, online | The screen changes at once. Two seconds later it is sent. Nothing is shown |
| Edits in the metro | Same. It is sent at the next return of the network with the app open, or at the next opening |
| Opens the laptop | The page asks once on opening and on each return to the tab. Data from the phone is there within a second or two |
| Both devices changed different things | Both changes are there. Nothing is shown |
| Both devices changed the same field offline | The one that reaches the server last wins. Nothing is shown |
| Edited an event another device deleted | It disappears. One line on that device: "« Dentiste » a été supprimé sur un autre appareil. [Restaurer]" |
| Removes a calendar | "Il disparaîtra de tous vos appareils. 3 tâches n'auront plus de cours." [Retirer] (R10 X2) |
| Restores a phone from a backup | Same account data on both. The copy is just another device |
| Session ended after a year, or password changed | Everything works. Settings row: "En pause, reconnectez-vous". One line on Home for this student only |
| Service switched off | Everything works locally. Account screen: "La synchronisation est en pause. Vos modifications sont gardées ici." |
| Signs out on a phone | "Garder les données sur ce téléphone" or "Les retirer de ce téléphone" |
| Signs out on the web | Always removed from the browser, after sending what waits |
| Deletes the account | One screen, one confirmation. The phone keeps its data and is signed out |

---

## 3. Answers to the 12 open points

### 3.1 Conflict unit and winner

**Per field. The last change to reach the server wins. No client time is used, so ties cannot exist.**

- The client sends only fields that differ from its base, with their new value.
- The account row is locked during the change, so two devices are always one after the other.
- Reason: R10 Z9 names this as the rule that old apps can keep for years. R01 measured that uploading a whole record on a stale copy fails in 95.6% of faulty runs. In my run the same planted bug fails after 58 scripts.
- Reason for arrival order: edit time needs a time per edit, and per edit storage is exactly what this design removes. It would also need a rule for wrong clocks: in X01 (variant 3) a phone one minute late loses its newer edit.

**Where it hurts.** Léa changes a colour on a laptop without network on 1 March, closes it, and changes the same colour on her phone on 20 March. She opens the laptop on 22 March: the old colour wins. Damage is one field of one record, visible, one tap to fix.

**Strongest counter-argument.** "Newest edit wins" is what students expect, and with elapsed device time capped at server time it can be made robust. X01 tested raw client clocks only, not corrected ones. If the beta shows this case is common, add an edit time to the request. The server can start using it without a new client format, because unknown request fields are ignored.

No text may promise "les plus récents" (R10 J2).

### 3.2 Delete, undo, and how long content is kept

| Question | Answer | Reason |
| --- | --- | --- |
| Delete against an edit | **Delete wins** for calendars, personal events and tasks | R10 J3. Reviving leaves partial records |
| The edit that lost | Kept on that device only, offered in one line with [Restaurer]. Only for text the student typed: event fields, task text. Not ticks, not order | Interviews disagree. S03 wants the edit to survive in 6 of 8. S02 calls a deleted event that reappears "a serious breach of trust". A private copy serves both |
| Undo of a delete | A **new id** for the event and its tasks | The old id is closed on the server. R06 C18 |
| Subject or class mark | Never deleted. A reset writes empty values | R10 J8. It also means no removal note for them |
| Deletion marker | Kept for the life of the account, about 100 bytes | R10 J4. No "away too long" case |
| Deleted content | **Blanked after 30 days**, by one statement in the existing nightly retention job | It is the only way to repair one student: the shared cluster restores as a whole (R10 J5) |
| Repair by support | Clear `deleted_at` and take a new version. The record comes back with its old id on every device | Clients never learn about deletion markers, so there is nothing to undo on their side |

Practice elsewhere: Syncthing also keeps a losing edit as a separate copy when a deletion wins ([docs](https://docs.syncthing.net/users/syncing.html), read 2026-12-23).

**Strongest counter-argument.** "Blank it at once" is smaller by one SQL statement and better for privacy. I keep 30 days because the first year of a new sync system is when a repair will be needed, and the statement costs nothing. The policy must say it.

### 3.3 Web when signed in, and shared computers

**The same local code as the phone. Not online-only.**

R10 (J13) says online only. X03 (Part 2) says local store with a safety net and ran a prototype. I side with X03, for a reason neither gives in this form: in this design **there is no queue to build on the web**. A signed-in edit is the same function as a signed-out edit: write the row. The runner compares and sends. Online-only would add a second write path with pending states and rollbacks for five kinds: 350 to 580 lines against 230 to 370 (X03 2.4).

R10's two arguments and my answers:

| R10 says | Answer |
| --- | --- |
| Safari deletes site data after 7 days of use without a visit | True. It only matters for an edit made offline and not sent for a week. Everything else is on the server. Online-only refuses that same edit at once |
| The current store falls back silently when storage is full | True of the current store, which X03 replaces anyway: today two tabs lose 40 of 80 edits. The new store reports a failed write |

Shared computer rules:

- One browser database per account, plus one for "no account". They never mix without a question.
- "Rester connecté sur cet ordinateur" is **unticked** by default. Without it, the session ends with the browser, and the next opening without a session **deletes the account database**.
- Sign-out tries to send, then deletes the database and ends the Keycloak session, so the next person must identify (R10 X13). If something cannot be sent, it asks once.
- The page says that Google itself stays signed in on this computer.

**Strongest counter-argument.** Private events sit on a library PC when the student forgets to sign out. An online-only page would also have to show them, but would leave nothing on disk. The unticked box is the real protection, and it depends on the student.

### 3.4 Personal events and order of tasks

- **Start and end are one field**, `time`. Title, colour, place and description are separate fields.
- Reason: a separate start and end can combine into an event that ends before it begins. R03 M3 wanted the whole event as one unit. R10 J1 answers it: send only what changed.
- The edit form must write only the fields the student touched. Because edits are found by comparing with the base, a form that rewrites the same values sends nothing. This falls out of the design for free.
- **Order of tasks: one text position per task** (`fractional-indexing` 4.0.0, [npm](https://www.npmjs.com/package/fractional-indexing), checked 2026-12-23). A drag changes one row. Ties are broken by id. X01's move function is 27 lines (`src/checklist.ts`).

**Strongest counter-argument.** Integers exist today and need no library or migration. But one drag then rewrites every row, so two devices that each move one task mix both orders. Here the smaller option costs more.

### 3.5 First sign-in when both sides have data

| Situation | Question? | Result |
| --- | --- | --- |
| Account empty | No | Everything on the device goes up |
| Device empty | No | Everything in the account comes down |
| Same account as before, after "Garder" | No | The base was kept, so this is a normal sync |
| Both hold data | **Yes, on the device that signs in** | Below |
| Data on the device came from another account | **Yes**, same dialog | Below |

> **Ce téléphone et votre compte contiennent des données différentes**
> Sur ce téléphone : *L2 Informatique*, 4 événements, 12 tâches
> Dans votre compte : *L3 MIAGE*, 9 événements
> **[Tout réunir]** [Utiliser seulement celles du compte] [Annuler]

| Answer | Effect |
| --- | --- |
| Tout réunir | Union. Nothing is deleted. On a field both sides set, **the account wins**. The device fills only fields the account never had |
| Utiliser seulement celles du compte | The device's data is removed after a second confirmation that names it. The account is not touched |
| Annuler | Signed out. Nothing changed |

- "Never had" and "emptied" are different. An emptied field is stored as `null`, a field nobody set is absent. The device fills only absent fields. This is what stops a cleared note from coming back (3.13).
- **Same school feed on both sides** is the ordinary case. The client cannot see it because it never receives feed addresses (R10 L2). The server compares addresses, keeps the first subscription and answers `merged: from, to`. The student sees one calendar.
- Same mark on the same class: one record, by its natural key. Same personal event typed twice: two events.
- **The first device to sign in sets the values.** A student who starts with the old phone sees its older title beat the new phone's (X01, "First-merge ties"). Only for records both devices share, mostly after an OS transfer. No rule without clocks avoids it.
- **Undoing a mistake**: remove the calendar that should not be there, one tap, on every device. Personal events must be deleted one by one. There is no "undo merge" button.

**Strongest counter-argument.** R06 and R09 want no question on a phone. Dropping it saves about 120 lines. The cost is the sister's tablet, and it has no undo, so the question stays.

### 3.6 Server storage and validation

**One generic table, `sync_record`, with the content as JSON. Validation lives in one server file, one rule per field.**

- The server never searches inside the content, except calendar ids. So typed columns would give five tables, five mappers and five migrations for nothing.
- R04 measured the generic shape: 439 MB for 6,000 accounts of 150 records, 13.6 ms for a push of 200 changes, 0.5 ms for "nothing new".
- Unknown fields from a newer app are stored under a size limit and returned as they are (R10 Z13). A field of a known name must pass its rule.
- **A bad field is refused alone.** It never blocks the rest of the batch.

**Strongest counter-argument.** With typed columns Postgres itself refuses bad data, and support can read it. Here a validation bug stores nonsense in JSON. The answer is the list of field rules plus the client's own check on reading. If hidden classes must one day silence alerts on the server (R10 section 5), an index on one JSON key is enough.

### 3.7 Calendars

**The record id is the server's calendar id.** The account stores a subscription, never a copy of the calendar.

| Field | Where it lives | Why |
| --- | --- | --- |
| Token, name, school | On the server's `calendar` row, joined into the answer | One copy. No token in account data (R10 J20) |
| Shown or hidden | Record | Follows the student |
| Colour | Record, used by the web only today | The phone stores it as an unknown field and leaves it alone |

**Name.** It stays where it is today: a rename is an online request, and the server's name overwrites the local one at each refresh (`mobile/src/features/calendar-sources/data/user-calendars/rename.ts:17-23`, `mobile/src/features/calendar/data/sync/sync.ts:125-133`). It therefore follows the student for free. Cost: two people who share one token share the name, as today, and a rename needs the network, as today. R03 (M4) and R06 (D9) want a private name. That needs a second name and a precedence rule for a case nobody reported.

**Who may delete the shared row: only time.**

| Actor | "Remove" means |
| --- | --- |
| Signed-in student | A removal note. Gone from all their devices. The shared row is not touched |
| Signed-out holder | Gone from this device. The app calls today's delete route, which now only shortens the row's life |
| Old app version | Same route, same harmless effect |
| 365-day purge | Skips a calendar that is in a live account |

How the life is shortened, without a new column or job (OBSERVED in code): the purge already deletes rows whose last access is older than 365 days (`server/src/modules/data-retention/repositories/data-retention.repository.ts:14-42`), and every opening by any holder refreshes that date (`server/src/modules/calendar-sync/services/calendar-sync-all.service.ts:109`). So `POST /v1/calendars/delete` sets the last access to **335 days ago**. If nobody opens the calendar for 30 days, the existing purge removes it. If anybody does, it lives on.

- Cost: a calendar not opened for 14 days is not refreshed in the background (`INACTIVITY_DAYS`, `calendar-sync.constants.ts:8`). Another holder misses change alerts until they open the app once.
- The delete and the purge are **not live**: production runs `main-c7e9d910`, which has neither (V01, R10 K3). This change must land with or before #706. After that, installed apps depend on the meaning.
- The policy sentence "supprimer un calendrier dans l'application le supprime de nos serveurs" (`web/src/locales/fr/privacyPolicy.json:95`) becomes "dans les 30 jours, sauf si quelqu'un l'utilise encore".

**Strongest counter-argument.** R10 K2 and Z5 want a subscription id of our own with a replaceable server id. That is needed if a server id changes while the subscription lives. In my design that happens only when two subscriptions merge, and then one record ends and the other stays. If a later feature "replace the link" (R10 X4) must keep the calendar, it can use the same `merged` answer.

### 3.8 Session end

- Phone: 365 days without use, then signed out. The realm must be set before the first user: a client can only shorten it (X04 3.1).
- Web: with "stay signed in", 30 days without use. Without it, until the browser closes.
- Three states only: **signed out, signed in, paused**. Paused means Keycloak refused the refresh with `invalid_grant`. A network error, a 5xx or a 401 from our API is never a signed-out state (R10 Y7).
- **Waiting edits are ordinary rows.** Nothing expires, nothing fills up, there is no queue limit. After a new sign-in with the same account, the next comparison finds them.
- Where it shows: the Settings row, and one line on Home for signed-in students only. S01 C5: two students felt safe for three weeks with sync stopped, because the message was in Settings only. The owner decides on the Home line. I recommend it: it reuses the status line that exists and promotes nothing to anyone without an account.

**Strongest counter-argument.** A 365-day session on a lost phone is long. The screen lock, "sign out everywhere" and a password reset cover it. A shorter session would create the pause that students did not notice.

### 3.9 Event identity

Follow X02 as written (R1, R2, R3): a mark or a task stores a **snapshot of its class**, and each device finds the class at read time, content first, id second. The record is never rewritten.

```json
{ "uid": "ADE-6071...", "calendarId": "8c1f...", "title": "TD Algèbre", "titleKey": "td algebre",
  "startsAt": "2026-10-05T08:00:00.000Z", "endsAt": "2026-10-05T10:00:00.000Z",
  "location": "B12", "hadTwin": false }
```

- The snapshot is **one field**, so it can never be half from one device and half from another.
- Record id of a class mark: **the event's uid alone**. X02 proposes kind + calendar + uid. I leave the calendar out because its id changes in a merge, and the phone already keeps one row per uid across calendars (`mobile/src/features/calendar/data/sync/repository.ts:78-81`). `hidden` and `exam` are two fields of that one record.
- Two marks can resolve to the same class. An exact match (rule 1) then beats a looser one, and the smaller id breaks a tie. Every device gets the same answer without a clock.
- `calendarId` is only a hint for searching first, so a merge does not touch it.
- Orphans follow X02 R3: hidden event shows the class again, exam stays listed until its date, tasks are always listed under the old title with "attach to another class".

**Strongest counter-argument.** Server-issued ids would remove the resolver from both clients. X02 measured the gain at 0.22% to 0.47% of cases, for a large server change.

### 3.10 Client architecture

**Capture by comparing with the base, plus a removal note. Neither triggers nor capture in repositories.**

| | Triggers (X05 choice) | Repositories (R03, X05 second) | Base and notes (this design) |
| --- | --- | --- | --- |
| Code per edit path | None | Every write path, about 20 | **None** |
| Code per delete path | None | Yes | 3 functions |
| Forgotten path | Cannot happen for writes | Edit silently never sent | Edit: found anyway. Delete: item comes back, visible |
| Local tables emptied by accident | Queues a delete per row: needs an environment marker and a brake | Nothing recorded | **Rows are put back**, nothing sent |
| Migrations | Triggers dropped and rebuilt | None | None |
| "Changed and changed back" | Sent | Sent | **Not seen** |
| Extra storage | Small | Small | A second copy of the data, 309 KB heavy |

X05 section 2 rejected plain comparison with good reason: after a local wipe it reported 6,300 deletes. I removed exactly that part. OBSERVED in my model: 30 records on the server, tables emptied, next sync. With plain comparison the account starts to empty (30 to 27 with one batch of 3). With notes the server keeps 30 and the phone gets 30 back.

X05 also measured the comparison: 4.3 ms for 6,300 rows on a PC. NOT CHECKED on a phone.

**The rollback question.** X05 chose triggers for one reason: an over-the-air rollback can run a bundle that knows nothing about sync, and triggers keep recording. I checked it:

- OBSERVED: the runtime version is a fingerprint of the native parts (`mobile/app.config.ts:189`). A build only runs bundles of its own fingerprint.
- If the first sync release is a store build with **new** native parts, no bundle without sync exists for it. X05's reason disappears.
- If `expo-secure-store` ships in v4.0 (R11 section 6.1, option A), v4.0 and the sync release can share a fingerprint, because the app version is not part of it (R11 section 5.2). Then a bundle without sync **can** reach a phone that has an account, by an operator's rollback or a fallback after a crash (INFERRED).
- **My design does not depend on the answer.** Edits made under the old bundle are found by the next comparison. Deletions made under it carry no note, so those items come back. A reset under it is healed.
- Rule for the runbook either way: never roll production back past the first bundle that knows sync.

So the evidence does not push me to triggers. It would push a design with a queue to triggers.

**Against X01's recommended protocol** (field commands, outbox, cursor, command table). The server rules are the same: field merge, one lock per account, a counter, natural keys, absent against null, epoch and restore point. The memory on the phone is the one of X01's variant 4. This table shows what happens to the five bugs X01 found in its own version:

| X01 bug | Here |
| --- | --- |
| 1. A repeated command answers "ok" and the phone keeps an old value forever | The answer to a repeated batch carries the whole account |
| 2. An accepted edit is forgotten before a pull has passed it | Impossible: acceptance and the new base are one answer, one transaction |
| 3. A server restore undoes accepted edits | Same fix as X01: `restored` |
| 4. A form that saves every field undoes another phone's edit | Impossible: equal values are not a change |
| 5. The merge gives an unsent create a new id | No merge step rewrites a frozen batch |

Two more differences. X01 stores one row per edit (866 rows, 167 KB per student) and needs a clean-up after 180 days, after which a very old command is applied again. Here it is 100 ids in the account row and no job. And X01's client needed an index after a slow first version, because the outbox grows. There is no outbox here.

What X01's version does better: 0.3 KB instead of 36 KB on the second device, "nothing new" in 0.3 ms of phone time against about 10 ms for a comparison of 865 records (X01 variant 4, on a PC), and it sees "changed and changed back".

**Applying**: one synchronous SQLite transaction for rows, base and notes together. X05 measured 2 renders and no half-applied frame for 200 records. Rows that already match are not written.

**Shared package**: yes, `client-core/` as X03 section 3 describes: TypeScript source, no React, no storage library. It holds title rules, exam rules, limits, the class resolver, and `plan` and `apply`. Without it the two clients disagree and sync gets the blame. The server does not import it.

**Strongest counter-argument.** Comparing is unusual next to an outbox, and "changed back" is a real gap. But the outbox versions need a queue, a frozen batch, acknowledgement by id, compaction and a limit. Here the frozen batch is the only one left.

### 3.11 What ships when

| Before accounts, helps everyone | First signed-in release (4.1) | Later, if asked | Refused for good |
| --- | --- | --- | --- |
| Class snapshot, resolver, list of tasks without a class | Sign-in with 3 methods, account screen, deletion | OS transfer iPhone to Android (R10 4.1) | Real-time channel |
| Hidden events and exams in tables, not blobs | All 5 kinds, both platforms | Trash screen | Operation log, CRDT, sync engine |
| Refresh calendars when the app returns to the front | Merge question, sign-out question | Hidden classes silence alerts | Conflict screens, "undo merge" |
| Status per calendar | Restore line, paused state | A calendar hidden on this device only | Any prompt to create an account |
| Delayed calendar delete | Sign out everywhere | Self-service export | Preferences following the account |
| Shared rules package | | Passkeys, QR sign-in | Server-sent reminders, personal feed |
| Web: new store, hidden events, personal events, tasks | | Tasks hub on the web | University login |
| Fixture tests that freeze event ids and titles (R10 X1) | | Background sync | |
| Native parts and version header in v4 (R11 6.1) | | | |

All five kinds come in one release. Shipping calendars alone first would be smaller, but the owner's words are "everything follows".

### 3.12 Off switch, old clients, restore, account deletion

| Topic | Answer |
| --- | --- |
| Off switch | One row in the existing `feature_flag` table. The sync route answers `503 SYNC_PAUSED`, sign-in is hidden, deletion still works. A second row stops new sign-ins only. R08 has a third for writes: with one endpoint, "pause" covers it |
| Old clients | Each request carries a schema number. Too old: `426`. Only sync stops, never the app. Flutter and v4.0 never call this route |
| App update that learns a new field | The client asks once for the whole account (`version: null`). Without that, the field stays empty on that phone. OBSERVED with a planted bug |
| Database restore | `epoch` and `restored`, see 4.5. Phones send back what was lost since the backup |
| Forgotten runbook step | If a client's version is higher than the server's with the same epoch, the server declares the restore itself. This only helps until the counter catches up, so the step stays mandatory (R08 6.2) |
| Account deletion | Our data is erased in the request. A job then revokes the Apple token and deletes the Keycloak user, and retries until done |
| Deleted accounts after a restore | R08's ledger: one small object per erasure in the backup bucket, replayed after any restore |

### 3.13 The five points from the gap hunt

| Point | How this design answers |
| --- | --- |
| **Cleared values come back, edits confirmed before a restore are lost** (R10 1.1) | There are three separate rules, not one merge. Filling from the device happens **only without a base** (first sign-in) and only into **absent** fields. After a restore the base is **kept**, and records not newer than the backup are sent again. OBSERVED: with the filling bug planted, "note: old" returns on both phones. In the design it stays cleared. With the restore rule removed, records vanish after 1 script |
| **K2, calendar identity** | Record id = server calendar id. On `merged`, one local transaction moves the cached classes to the new id, drops the old calendar and applies the rest. Then push registration and a refresh run. Marks and tasks keep working because `calendarId` in a snapshot is only a hint |
| **K5, ids up to 512 bytes** | `id text CHECK (octet_length(id) BETWEEN 1 AND 512)`. No UUID type anywhere. Padded ids are trimmed once, in the migration before sync, tasks included (R10 Y6). The ignored Flutter `deleted_at` column is dropped in the same migration, so nobody can read it as a deletion (R10 Y5) |
| **K3, delete not live yet** | Used: "delete" becomes "forget in 30 days unless used" before #706 is promoted (3.7) |
| **Text Postgres refuses, limits, bytes** (R10 3.2) | The client removes NUL and lone surrogates and normalises to NFC when it builds a batch. The server checks again **per field**. Too long: the field is refused alone, stays on the phone, and the item says so. Batches stop at 1 MB, 64 kB per record. On `413` the batch is halved |

Where I disagree with R10's opinions: J13 (web online-only), Z5 (own subscription id), J6 ("absence never deletes").

On J6: here a record missing from the answer **is** removed locally, if this device had seen it accepted. R10 forbids that because a partial or restored answer would erase data. X01 shows it too: even the softer rule "delete it if it has no unsent change" loses data after 12 scripts, because of restores. It is safe here for two reasons that must both hold: the answer is always the whole account, and after a restore the rule flips to "send it back". OBSERVED: with that flip removed, 89 of 2,502 scripts lose a record. With it, none of the final 22,759.

---

## 4. Server

### 4.1 SQL

```sql
CREATE TABLE account (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer           text NOT NULL,
  subject          text NOT NULL,
  epoch            uuid NOT NULL DEFAULT gen_random_uuid(),
  version          bigint NOT NULL DEFAULT 0,   -- one more for each changed record
  restored_version bigint NOT NULL DEFAULT 0,   -- version right after the last restore
  recent_batches   jsonb  NOT NULL DEFAULT '[]',-- last 100: [{ "id": ..., "refused": [...] }]
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  UNIQUE (issuer, subject)
);

CREATE TABLE sync_record (
  account_id uuid   NOT NULL REFERENCES account (id),
  kind       text   NOT NULL,
  id         text   NOT NULL CHECK (octet_length(id) BETWEEN 1 AND 512),
  version    bigint NOT NULL,
  data       jsonb  NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (account_id, kind, id)
);

-- For the purge: "is this calendar in a live account?"
CREATE INDEX sync_record_calendar_idx ON sync_record (id)
  WHERE kind = 'calendar' AND deleted_at IS NULL;
```

No email, no device, no session, no history. The email is read from the token for display (R10 J16).

### 4.2 Records

| Kind | Id | Fields | Can be deleted |
| --- | --- | --- | --- |
| `calendar` | Server calendar id | `visible`, `color`. Added in the answer: `token`, `name`, `schoolName`, `schoolId`, `createdAt`, `lastUpdatedAt` | Yes |
| `subject` | Title key | `rawTitle` (required), `title`, `color`, `emoji`, `note`, `exam`, `hidden` | No, emptied |
| `class_mark` | Event uid | `class` (required, the snapshot), `hidden`, `exam` | No, emptied |
| `personal_event` | Existing id | `title`, `color`, `time` (all required), `location`, `description` | Yes |
| `task` | Existing id | `owner` (required, snapshot or personal event id), `text` (required), `done`, `position` | Yes |

`exam` is `"yes"`, `"no"` or `null` for automatic. `hidden` is `true`, `false` or `null`. "Shown again" is an explicit `false`, never a missing row.

Title key: one function in the shared package, the existing rule of `mobile/src/features/subject-customization/data/normalize.ts:19-27`: NFC, invisible characters removed, spaces collapsed, trimmed, lower case. The raw title is kept beside it (R10 J19, Z6).

Limits (R04 counts, R10 J17): 5,000 live records, 30 calendars, 64 kB per record, 1 MB per request, 60 requests per minute per account. Text: title 200, place 200, task 2,000, note and description 10,000 characters (INFERRED, to be set above what the v4 migration report shows).

### 4.3 `POST /v1/sync`

The body limit is raised for this route only. Express stops at 100 KB today (R01).

**One edit, sender up to date.** The usual case:

```http
POST /v1/sync
Authorization: Bearer <access token>
TimeCalendar-Client: TimeCalendar/4.1.0 (ios; build=57; channel=production; sync=1)

{ "schema": 1, "epoch": "51de4b5c-...", "version": 412,
  "batch": { "id": "0b6f...", "changes": [
    { "kind": "task", "id": "7c1e...", "set": { "done": true } } ] } }
```

```json
{ "epoch": "51de4b5c-...", "restored": 0, "version": 413, "applied": true,
  "refused": [], "merged": [], "records": null }
```

`records: null` has one exact meaning: **the account is your base plus your batch, nothing else**. It is sent only if the client had the latest version and every change was applied as sent.

**Something else changed too.** Same request, but the tablet moved the account to 415 meanwhile:

```json
{ "epoch": "51de4b5c-...", "restored": 0, "version": 416, "applied": true, "refused": [], "merged": [],
  "records": [
    { "kind": "calendar", "id": "8c1f...", "version": 3, "data": { "visible": true, "color": "#3355aa",
      "token": "k3J...", "name": "L3 MIAGE", "schoolName": "Université de Lille", "schoolId": "...",
      "createdAt": "2026-09-01T08:00:00.000Z", "lastUpdatedAt": "2026-12-22T06:10:00.000Z" } },
    { "kind": "task", "id": "7c1e...", "version": 416, "data": { "owner": { "...": "..." }, "text": "Réviser ch. 3", "done": true, "position": "a1" } } ] }
```

**First sign-in.** No version, no batch: always look before writing.

```json
{ "schema": 1, "epoch": null, "version": null, "batch": null }
```

**A new calendar the account already has under another id**, and a note that is too long:

```json
{ "schema": 1, "epoch": "51de4b5c-...", "version": 416, "batch": { "id": "9d20...", "changes": [
  { "kind": "calendar", "id": "e77a...", "create": true, "set": { "token": "Zp1...", "visible": true } },
  { "kind": "subject", "id": "algebre", "set": { "note": "<12,000 characters>", "color": "#aa3344" } } ] } }
```

```json
{ "epoch": "51de4b5c-...", "restored": 0, "version": 417, "applied": true,
  "refused": [ { "kind": "subject", "id": "algebre", "fields": ["note"], "reason": "too_long" } ],
  "merged":  [ { "from": "e77a...", "to": "8c1f..." } ],
  "records": [ "... the whole account ..." ] }
```

The colour was saved, the note was not. `token` proves the student may use that calendar. It is checked against the id and not stored.

### 4.4 Transaction

1. Check the switch, schema number, token, body size.
2. **No batch and same version**: one read of the account row, answer `records: null`. No lock. R04 measured 0.5 ms.
3. Find or create the account by issuer and subject. `SELECT ... FOR UPDATE`. If `deleted_at` is set: `410`.
4. If the epoch is the same but the client's version is higher than ours: take a new epoch, set `restored_version = version` (undeclared restore).
5. Batch id already in `recent_batches`: apply nothing, `applied: true`, **repeat the same refusals**.
6. Otherwise, if the epoch matches, apply each change in order (below). Remember the batch id and its refusals, keep the last 100.
7. If the epoch differs, do not apply. The client will compare again.
8. Read the live records under the same lock, or decide on `null`. Commit.

Per change:

| Change | Record state | Effect |
| --- | --- | --- |
| `delete` | Live | Mark deleted, new version |
| `delete` | Deleted or unknown | Nothing |
| `create` or `set` | Deleted | Ignored, and the whole account is sent back |
| `set` | Unknown | Ignored, and the whole account is sent back |
| `create` | Unknown | Check required fields. A calendar also checks the token and looks for the same address |
| `create` or `set` | Live | Valid fields replace old values, new version |

"Whole account sent back" matters. My first version answered `null` there too. The simulator found phones that kept an item the account did not have. With the rule above it finds none, and the planted bug `ignoredIsFine` shows it again (8 in 2,404 scripts).

**Same address**: webcal becomes https, host in lower case, query kept, compared inside the account only, at most 30 rows. Two accounts never learn about each other.

### 4.5 Restore

```sql
-- After restoring, before opening traffic:
UPDATE account SET restored_version = version, epoch = gen_random_uuid();
```

A client that was ahead (`version > restored`) keeps its base. For each record whose version is `<= restored`, its own copy is newer or equal, so it wins whole. Records it has and the server lacks are sent again. Records it had deleted are deleted again. Phones heal the account without a message.

Not healed: changes made only on the web by a student whose browser was cleared, a device that sleeps through two restores, and the four rare shapes listed in X01 (for example two phones both ahead of the backup by different amounts: the first to sync wins). I accept them, as X01 does.

### 4.6 `DELETE /v1/account`, other routes and errors

`DELETE /v1/account` locks the row, deletes all `sync_record` rows, sets `deleted_at`, writes the ledger object, starts the job, answers `202`. The account row stays for 24 hours so that an access token still valid for up to 5 minutes (X04 3.7) meets `410` and cannot create a new account. The job then removes the row.

`POST /v1/account/sign-out-everywhere` calls Keycloak's `logoutUser`, which also ends offline sessions (X04 3.3).

`GET /v1/client-configuration` as in R11 5.2: sign-in offered or not, sync on or paused.

| Code | Meaning | The client |
| --- | --- | --- |
| 200 with `refused` | Some fields were not accepted | Keeps them locally, marks the item, tries again when they change |
| 400 | Our bug | Reports it, waits, keeps everything |
| 401 | Token not accepted | One refresh, then waits. Never signs out by itself |
| 410 | Account deleted | Signs out, keeps local data |
| 413 | Too large | Halves the batch |
| 426 | App too old | Stops syncing, says "update the app" on the account screen |
| 429, 503, anything else | Later | Waits with random growing delay, respects `Retry-After` |

The global validation pipe refuses unknown fields (`server/src/config/configure-main-app.ts:24-30`). This route needs its own validation, or a newer app would be rejected whole.

---

## 5. Mobile

### 5.1 Two small tables

```sql
CREATE TABLE sync_state (
  id       integer PRIMARY KEY CHECK (id = 1),
  state    text NOT NULL DEFAULT 'never',   -- never | connected | kept
  account  text,                            -- which account the base belongs to
  epoch    text, version integer,
  app      integer,                         -- record format this base was written with
  base     text NOT NULL DEFAULT '{}',      -- the account as last seen, known fields only
  inflight text,                            -- frozen batch waiting for an answer
  lost     text NOT NULL DEFAULT '[]'       -- typed text that lost to a deletion
);
CREATE TABLE sync_removed (kind text NOT NULL, id text NOT NULL, PRIMARY KEY (kind, id));
```

"Paused" is not stored here: it is "connected, but the token store has no valid session".

### 5.2 The whole sync, in code

```ts
// 1. What changed here? Runs only when we are about to sync.
function plan(rows, base, removed, refused): Change[] {
  const changes = []
  for (const [key, mine] of rows) {
    const known = base[key]
    const set = known ? differs(mine, known) : withoutNulls(mine)   // absent and null are equal here
    drop(set, refused.get(key))                                     // refused and unchanged since
    if (!isEmpty(set)) changes.push({ key, create: !known, set })
  }
  for (const key of removed) if (base[key]) changes.push({ key, delete: true })
  return changes                                                    // a missing row alone says nothing
}

// 2. Freeze the batch in sync_state.inflight, then send. A retry sends the same bytes.

// 3. One SQLite transaction.
function apply(answer, request) {
  const first   = state.account !== request.account                 // no base for this account
  if (first) clearRemovalNotes()                                    // they belonged to someone else
  const base    = first ? {} : state.base
  const settled = answer.applied ? base + request.batch - answer.refused : base
  const remote  = answer.records ?? settled
  const back    = !first && answer.epoch !== state.epoch && state.version > answer.restored
  const stale   = (key) => back && remote[key].version <= answer.restored

  for (const { from, to } of answer.merged) moveCalendar(from, to)

  for (const key in remote) {
    const mine = rows[key]
    if (!mine && removed.has(key)) continue                         // my deletion is on its way
    if (!mine) { stale(key) && !settled[key] ? noteRemoval(key) : write(key, remote[key]); continue }
    if (stale(key)) continue                                        // my copy is newer than the backup
    write(key, merge(mine, remote[key], settled[key], first))
  }
  for (const key in rows)
    if (!(key in remote) && settled[key] && !back) { rememberLostText(key); remove(key) }

  clearNotes((key) => !(key in remote))
  save({ base: knownFieldsOnly(remote), epoch, version, app, inflight: null, state: "connected" })
}
// merge, per field: my value if it differs from settled. First sign-in: my value only if
// the account does not have the field at all. Otherwise the account's value.
```

`base` keeps **only fields this version of the app stores**. Otherwise a new field looks "emptied by the student" after an update. OBSERVED with the planted bug `keepUnknown`: the description is erased on the server and on both phones.

### 5.3 What changes in the app

| Place | Change |
| --- | --- |
| `user-calendars/repository.ts:55`, `personal-events/data/repository.ts:95`, `event-checklists/data/repository.ts:81` | `noteRemoval` in the same transaction, only when connected. The personal event also notes its tasks |
| `subject-customization/data/repository.ts:45,56,64` | When connected, reset writes empty fields instead of deleting the row. The list skips empty rows |
| Undo of a deleted event or task | New ids, tasks included |
| `user-calendars/pending-deletes.ts` | A signed-in removal must not queue the server delete |
| `calendar-sources/data/user-calendars/repository.ts` | `moveCalendar(from, to)`: classes and calendar in one transaction. `commitSync` drops classes whose calendar id is unknown (`calendar/data/sync/repository.ts:58-76`), so this must be one step |
| `src/db/reset.ts` | Also clears the two sync tables |
| Screenshot seed | Refuses to run when connected |

**When does it run?** Launch, return to the front, network back, pull to refresh, and 2 seconds after a change in one of the five tables. The last one needs no new hook: `subscribeToTableChanges` exists (`mobile/src/db/table-changes.ts:10`). One run at a time. No background task, as X05 recommends.

**Order at sign-in on a new phone**: sync, then refresh calendars, then show counters.

### 5.4 Local release before accounts

As X05 section 3 and X02 R1, in one additive migration:

- `class_mark` table with the snapshot, `hidden`, `exam`. New columns `exam`, `hidden` on subjects, `position` and the snapshot on tasks.
- The old hidden and exam blobs are imported by **difference with a saved source text**, are never written again and never deleted. A bundle from before still finds its data.
- Hidden events are read through a small synchronous store, because a live query is empty on the first frame and hidden classes would flash (X05).
- Ids trimmed on both sides, `deleted_at` dropped, text limits added to forms.

Dropping a column is not additive. X05 warns that an old bundle breaks on it. So `deleted_at` leaves the Drizzle schema first, and the column itself one release later.

---

## 6. Web

- **Dexie** (X03 Part 1), one table per kind plus the same two sync tables. Databases: `timecalendar` without an account, `timecalendar-<account id>` with one.
- Same `plan` and `apply` from `client-core/`. X03 ran a shared 71-line core on Dexie and SQLite: 300 hostile runs, no divergence. That core used a queue, so it must be rerun with this one.
- **One tab talks to the server at a time**, by a Web Lock named after the account. Tabs see each other's writes through Dexie.
- An old tab can recreate a deleted account database (X03 5.3, OBSERVED). So each tab checks a "closed" marker for that account before opening it, and closes on `versionchange`.
- The old `localStorage` blob is imported by difference and never written again (X03 5.4).
- One quiet line when an edit has waited more than a few seconds: "Enregistré dans ce navigateur, pas encore envoyé". Nothing when all is well.
- Before adding what this browser holds to an account, it asks, with names, exactly as on the phone.
- The calendar limit goes from 12 to 30, and one calendar too many must not stop all of them (R10 Y14).

**Parity without an account** (X03 4.3): shared rules, safe store and colours, hidden events, personal events, tasks, orphans. About 3,200 to 4,600 lines. Not included: the tasks hub, drag to reorder (up and down buttons instead), reminders.

X03's warning is accepted: parity before accounts creates a second set of edits. Marks merge by key. A personal event typed on both sides appears twice.

---

## 7. Identity and account

Take X04's tested settings as they are (its section 5). The decisions that matter to a student:

| Topic | Setting |
| --- | --- |
| Address | Own realm at `sso.timecalendar.app` (R05). Cannot change after the first user |
| Methods | Google, Apple, email with password. A private-login option is required on iOS once Google is offered ([guideline 4.8](https://developer.apple.com/app-store/review/guidelines/), checked by R10 on 2026-12-23) |
| Email sign-up | Email first, password after the link. This blocks somebody from pre-registering a student's address (X04). Link valid 24 hours |
| Same person, two methods | No automatic linking. "Add Apple to this account" from the account screen. After sign-in, always show which email and method is used, and "Compte créé" when it is new. This is the only guard against "my account is empty" |
| Session | 365 days unused on phones, 30 on the web. Refresh token reuse 2, one refresh at a time in the app |
| Token check | Audience `app`, type Bearer, and client in `["app", "timecalendar-mobile"]`. Without the last two, other tokens of the realm pass (X04 3.9) |
| Phone storage | Refresh token only, in `expo-secure-store`, this device only. Three results: token, none, **cannot tell**. The last one means wait (R10 Y10) |
| After reinstall on iOS | The keychain may survive. A session without local sync state is deleted at first start |
| Web | Server-side session in Redis behind a cookie (R05). The browser never sees tokens |
| Name | Email only. First and last name are removed from the profile |
| Password reset | "Sign out other devices" ticked by default |

Data held about a student: issuer, subject, dates, records. The account screen shows email, method, last sync, sign out, sign out everywhere, delete.

Deletion is one screen with one confirmation, in the app and on a public web page (Google Play asks for one, R10 L12). It never needs Keycloak to be up.

---

## 8. Operations and rollout, in order

Server before clients, migrations only add, everything off until the end (R11 section 6).

1. **Now**: change calendar delete to "30 days unless used" and make the purge skip live accounts, before #706 is promoted. Freeze event ids and titles with fixtures.
2. **In v4 if it is not submitted yet**: `expo-secure-store`, the second URL scheme, the client version header (R11 option A).
3. **While v4 rolls out**: shared rules package, web store and parity, realm on preprod, server tables and routes switched off.
4. **v4.0 quiet for about two weeks**: the local release of 5.4. This moves real student data, so it goes alone.
5. **Sync against preprod** on the preview channel. Rerun the simulator on the real code, with every planted bug.
6. **Production, dark**: realm, switches off, alerts, erasure ledger, one restore drill with the real runbook.
7. **4.1**: sign-in visible only if the native version is at least the reviewed one **and** the server offers it (R11 5.2). Team, then 20 to 50 testers, then staged.
8. **Web accounts** in the same window.
9. General opening between February and June, not in September (R07 11.3).

**Must be fixed before the first real user, because it cannot change later**: record kinds and keys, snapshot fields, null against absent, epoch and restored, the error codes, the realm address, the published periods.

**Alerts** (4 instead of R11's 6): sync errors above 2% for 15 minutes, 95th percentile above 1 second, deletion job stuck for 24 hours, sign-in failures. **One product signal**: number of refused fields per day. It should be near zero.

**Privacy text and stores**: the promises that become false are listed in R07 section 7 and R08 section 3. They change in the same release as 4.1, not before.

**Prerequisites that are not mine**: Postgres 14 is out of support and the provider will upgrade it (R08 5.1); preprod and production share a cluster.

---

## 9. Edge cases

| Case | Verdict | What happens |
| --- | --- | --- |
| Lost answer, retry | Cover | Same frozen batch, known id, applied once |
| Crash between answer and save | Cover | One transaction. Either all or nothing |
| Phone cloned by an OS transfer or backup | Cover | Two devices with the same base. A copy that resends the same frozen batch is recognised by its id |
| Cloned while an edit was still unsent, then changed or deleted on one copy | Accept | The other copy may send the older value, or the item returns once. X01's protocol handles this better |
| Local database wiped or damaged | Cover | Base is in the same file, so it is gone too: next sync is a full download |
| Only the data tables emptied | Cover | Rows come back. Nothing is deleted in the account |
| Remove a calendar while a refresh runs | Cover | Already handled by `commitSync` |
| Same school feed on two devices | Cover | Merged, no question about it |
| School changes every id | Cover | X02 resolver |
| Remove a subject style on one device, change its note on another | Cover | Fields are independent |
| Same uid in two calendars | Accept | One mark for both, as today on the phone |
| Signed out with an unsent removal, then signs in to **another** account | Cover | The notes are dropped. My simulator found this: before the fix, the old note deleted the calendar in the second account |
| Deletes something while signed out, then signs in again | Accept | It comes back, because the account still has it. The safe direction |
| Edits, then signs out with "remove" offline | Accept, warned | The dialog says how many changes were not sent |
| Tick and untick offline while the other device ticked | Accept | The other device's tick stays |
| Old offline edit arrives late | Accept | It wins on that field |
| Task added on the laptop to an event the phone just deleted | Accept | Shown in "tasks without a class" |
| Over-limit text | Cover | Stays on the device with a reason. Forms prevent it |
| 31st calendar | Cover | Stays on the device, marked "not synced" |
| Two restores while a phone sleeps | Accept | It may lose what it sent between them |
| Emptied on one phone right after a restore, older copy on another | Accept | The older value can return once. Seen once in the simulator |
| Two profiles or dual apps on Android | Cover | Two ordinary devices |
| Siblings on one account | Refuse | Everything mixes. One help line |
| Export button | Refuse for now | By hand on request |
| Account content larger than 5,000 records | Refuse | New records stay local, with a message |

---

## 10. Size

Lines without tests, INFERRED. Basis: X05's real patches, X01's code sizes, X03 section 4.3, R11 section 7. The protocol itself is small everywhere: X01 needed 158 lines on the server and 192 on the client, my dense model about 45 and 130. X01 expects real code to be two to three times a prototype.

| Part | Lines | Basis |
| --- | --- | --- |
| Server: accounts, token check, deletion job, sign out everywhere | 500 to 750 | R04, R05 |
| Server: sync route, field rules, calendar join and merge | 450 to 650 | X01 server 158 lines, plus checks, HTTP, limits; R04 |
| Server: delayed delete, purge guard | 60 to 100 | Read in code |
| `client-core`: rules, resolver, `plan`, `apply` | 600 to 850 | X01 client 192 lines; X02 |
| Mobile: marks, exams and order into tables | 400 to 550 | X05: +196 -65 for hidden events alone |
| Mobile: table adapters, runner, HTTP | 450 to 650 | X05: 250 to 400 for the runner |
| Mobile: sign-in, account screen, questions, paused state | 900 to 1,300 | The sister app's sign-in, R11 7.1 |
| Web: parity without an account | 3,200 to 4,600 | X03 |
| Web: session, sync adapter, account screens | 700 to 1,000 | X03 2.4, R05 |
| Platform: realm, DNS, mail, alerts, ledger, runbook | 400 to 600 | R11 4.4 |
| **Total** | **7,700 to 11,100** | About as many test lines |

More than 40% is web parity, which the owner wants with or without sync.

**Tickets: about 33**, against R11's 41 to 50.

| Group | Tickets |
| --- | --- |
| Before accounts, server and phone (delayed delete, fixtures, header and native parts, rules package, resolver and orphans, marks to tables, refresh on return and calendar status) | 7 |
| Web parity | 7 |
| Server (accounts, sync route, field rules, calendar merge, deletion, switches) | 6 |
| Phone (sign-in, account screen, core, adapter and runner, merge and sign-out questions, paused and restore lines) | 6 |
| Web account (session, sync and lock, screens) | 3 |
| Operations (realm, alerts and ledger, restore drill, texts and stores) | 4 |

**What the smaller protocol saves, honestly**: about 300 to 600 lines on the clients against X05's queue, one table and one clean-up job on the server, one endpoint, and a class of bugs (cursor gaps, queue acknowledgement, trigger rebuilds). It does **not** shorten sign-in, parity, legal texts or operations, which are most of the work.

### Evidence that the small protocol holds

I ran my client and server inside X01's simulator, with its hostile scripts and its checker. OBSERVED, in memory, nothing written to disk.

| Run | Scripts | Actions | Flagged |
| --- | --- | --- | --- |
| Without restore, over-limit text or cloned phones | 11,529 | 225,034 | **0** |
| Without restore or over-limit text, cloned phones included | 6,600 | 130,694 | **0** |
| Without restore only | 9,716 | 191,742 | 8 |
| Everything | 11,230 | 220,971 | 13 |
| X01's 11 hand-written scripts for rare paths | 11 | | **0** |

**X01's protocol does slightly better here, and I want that seen.** On the same terms as my third line it had 0 failures in 6,593 scripts, and 2 in 6,300 with many restores. The three of my eight that I reduced come from an over-limit text (one) and from phones cloned while they held an unsent edit (two). X01 gives each edit an id at the moment it is made, so both copies of a cloned phone share it. My batch gets its id when it is sent.

**What the simulator taught me.** Three rules in this document come from failures in my own model:

1. Removal notes must be dropped when the phone joins another account. Before that, an old note deleted a calendar in the second account.
2. `records: null` is allowed only if every change was applied as sent. Before that, a phone kept items the account did not have.
3. Forms need text limits. A valid title followed by one that is too long leaves the first one in the account and the second on the screen.

The other flagged scripts I reduced to their smallest form were not two devices ending with different data. They were: a phone erased by its owner before it sent, an item edited then deleted on the same phone, "changed back" during a restore, a value emptied right after a restore, an edit made while the first sign-in was still waiting for its answer (the account wins, by design), and two cases of a phone cloned with an unsent item (the older copy arrives last, or a deleted item returns once). **I did not reduce every flagged script.**

One change to the checker: a value put back to what the server already has does not count as an edit. That is the "changed back" cost. It happened about 5 times in 100 scripts of this very hostile mix.

**Planted bugs.** Counts are failures per about 2,500 scripts. The design has 2 with the same seed. These runs came before rule 2 above, except its own line.

| Planted bug | Random scripts | X01's hand-written scripts | My directed cases |
| --- | --- | --- | --- |
| Pull overwrites unsent values | 97 | Found | |
| No restore rule | 98 | Found | |
| Whole record sent | 65 | | |
| Base dropped on restore | 52 | | |
| Refusals forgotten on a retry | 32 | | |
| `null` answer after an ignored change | 9 | | |
| No batch memory | 7 | Found | |
| Create revives a deletion | 7 | | |
| Batch rebuilt on retry | 3, not clear | Found | |
| Deletes made while signed out are sent | 3, not clear | Found | |
| Unknown fields kept in the base | 2, **not found** | Found | Found |
| No full copy after an app update | 2, **not found** | Found | Found |
| Missing row means delete | **Not found** | **Not found** | Found |
| Fill fields that were cleared | **Not found** | **Not found** | Found |
| Notes kept for another account | 2, **not found** | | Found |

Random scripts alone are not enough, as X01 also says. The project's test suite needs the directed cases by name.

What this does not prove: real Postgres, real SQLite on a phone, Dexie, real networks, and the parts I did not model: the Restore line, calendar tokens, resets of subjects, and the browser databases. My server was in memory with one lock per account. X01 ran the same lock on real Postgres 14.

---

## 11. The three weakest points

**1. "Changed and changed back" is invisible.** Tom ticks a task offline by mistake, unticks it at once. His tablet ticked it in the meantime. The tick stays. An edit queue would have sent "unticked" and his last gesture would have won. It is rare, small and visible, but it is a case where this design does less than a queue.

**2. Everything rests on one saved copy and three delete functions, and it is less proven than X01's protocol.** If someone adds a fourth way to delete an event and forgets the note, the event comes back at the next sync. The failure is visible and loses nothing, but students read "it came back" as "sync is broken" (S02). A test that lists every delete on the five tables must fail the build when a new one appears. The base also doubles local storage, and it is parsed at each sync: fine at 309 KB, NOT CHECKED at 2.2 MB on a cheap Android phone.

**3. A late offline edit wins, and nobody is told.** This is the accepted cost of server order. It hits one field and only after offline work on two devices, but the student who loses this way sees an older value replace a newer one, which is the opposite of what they expect. The design has no edit times, so adding "newest wins" later means recording them from that day on.

Also uncomfortable: a heavy student's phone downloads the whole account each time another device changed something. It is smaller than one refresh of a school calendar in many cases (INFERRED, NOT MEASURED), but it is waste.

---

## 12. What would make me drop it

| Evidence | What I would change |
| --- | --- |
| Accounts above 500 KB compressed for more than 1% of students, or beta phones that sync more than 30 times a day | Add "changes since version" to the same endpoint. The versions are already stored, so only deletion markers must be added to the answer |
| Parsing the base takes more than 100 ms on a cheap Android phone | One base row per record instead of one text |
| Beta testers report a value that "went back", more than once | Record edit times, use them on the server with a cap |
| "Changed back" reported by a real student | Record touched fields as X05 does, keep the rest |
| A port of my model to X01's real Postgres setup, about a day of work, shows a new kind of failure | Take X01's protocol. The server rules, tables and screens stay almost the same |
| The owner wants alerts silenced for hidden classes at launch | Typed storage for class marks |
| Production must be able to roll back past the first sync bundle **and** deletions made there must count | Triggers, as X05 recommends |
| Web parity is dropped | The shared package loses half its reason, and online-only on the web becomes cheaper |
| The v4 migration report shows that almost nobody has personal edits (R09) | Do not build accounts. Ship the "before accounts" column and stop |
