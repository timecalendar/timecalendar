# R01: What is idiomatic mobile sync

Lens: how mature products and published protocols sync a small per-user dataset, and what that means for TimeCalendar.
All web sources were checked on 2026-12-23. Code citations are relative to the repo at `02f4ed27` (origin/main) unless another repo is named.

## Summary

1. The established shape is the same almost everywhere: local database first, a persisted queue of unsent changes, client-made ids, a server-issued cursor, deletions kept as markers, safe retries, and a "start over" answer from the server.
2. For us that is one endpoint, `POST /v1/sync`, which takes unsent changes and a cursor, and returns results, changed records and a new cursor.
3. Conflicts: the server's arrival order decides, field by field, silently. Todoist, Figma and Linear work this way. No conflict dialogs, no duplicated copies, no device clocks.
4. Send only the fields the user changed. This matters more than the merge rule: in a model I ran, sending whole records let stale values overwrite newer ones in 96% of hostile runs, against 0% with changed fields only.
5. Downloading everything is fine at our size (about 200 records is 46 KB of JSON, 12 KB compressed). Uploading everything is what loses data.
6. Use a per-user version counter, taken under a row lock. Do not use `updated_at` or a shared Postgres sequence as the cursor: both skip rows, which I reproduced, and our own server already works around it with a 60 second lag.
7. The largest risks are in our data shapes, not the algorithm: hidden events and exam overrides are single JSON blobs, checklist reorder rewrites every row, deletes leave no trace, and Undo re-creates a deleted id.
8. The dirty flag plus generation pattern already in the notification code is safe for one value, but too coarse for records with several fields. Freeze each batch before sending and track unsent changes per field.
9. Sync on launch, foreground, reconnect, pull to refresh and shortly after an edit. Silent push and background tasks are unreliable by design and are not needed.
10. Over-engineering for this product: CRDTs, operational transforms, logical clocks, an operation log, websockets, per-device server state, merge previews with full undo, and adopting Replicache or Zero.

## Recommendations, ranked by confidence

### Very high confidence

**R1. The server's arrival order decides conflicts, per field.** Do not compare device clocks. This replaces the client `updatedAt` rule in `docs/local-cloud-sync-sharing-strategy.md:136`. Details in section 4.

**R2. Clients send changed fields, never whole records or whole documents.** A field that is not in the message is not touched. This is also what protects data written by newer app versions from older ones.

**R3. The cursor is a per-user counter bumped under a row lock, in the same transaction as the writes.** It is opaque to clients. Details in section 5, trap 1.

**R4. Every upload is a frozen batch with a UUID, saved locally before it is sent.** The server remembers applied batch ids. A retry returns the first answer and changes nothing.

**R5. Give every record an identity before sync ships.** One record per hidden event, one per exam override, one per subject, with a predictable key. This is a local migration that can ship with the standalone app.

**R6. The server can always answer "here is everything".** The response carries `full: true`, as Todoist's `full_sync` does. The client must implement it anyway for first sync, so it doubles as the repair path.

### High confidence

**R7. Deletion is final, except for an explicit Undo.** Late edits to a deleted record are dropped. Undo sends a full record flagged `restore`.

**R8. Records with a natural key are never deleted, only reset.** "Reset this subject" writes empty values. "Show this event again" writes `hidden: false`. This avoids the case where a key is marked deleted and can then never be used again.

**R9. On first sign-in, the account wins where both sides set the same field, and everything else is combined.** No preview screen.

**R10. Nothing is shown for a normal conflict.** Sync gets one quiet status line in settings.

**R11. Invalid changes are rejected one by one, not by failing the request.** One bad record must not block the rest forever.

### Medium confidence

**R12. Keep deletion markers until the account is deleted, with their content erased at once.** They are about 100 bytes each. This removes one reason for a forced full sync.

**R13. Use fractional index strings for checklist order.** One drag then changes one record.

**R14. Merge duplicate subscriptions to the same feed on the server.** Two devices that import the same link today get two calendars with different tokens.

**R15. Ask for a full sync when the app's data schema changes, and about once a week.** It costs about 12 KB and heals mistakes.

---

## 1. How this was checked

**Observed.** I read the sources listed at the end, the code at the cited lines, and ran three small experiments outside the repo:

- a payload size measurement on synthetic records shaped like ours;
- a cursor race on a throwaway local Postgres 19 beta (the project uses Postgres 14, `server/docker-compose.yml:15`; the locking behaviour involved is long-standing, but I did not test on 14);
- a randomised model of several devices syncing with one server, 5,000 runs per variant. Source in the appendix.

**Inferred.** Anything about how this applies to TimeCalendar, and every sentence marked "inference".

**Could not check.** See section 10.

## 2. The shared pattern

### 2.1 What nearly everyone does

| Ingredient | Why it exists | Seen in |
| --- | --- | --- |
| Local database is what the screen reads | Works offline, no spinners | Android guidance, Things, Linear, WatermelonDB, CloudKit |
| Persisted queue of unsent changes | Survives a killed app | CKSyncEngine, Linear, Replicache, Evernote (dirty flag), WatermelonDB (dirty flag) |
| Ids created by the client | Creation has to work offline | Figma, Todoist (`temp_id`), Google Calendar (optional), Linear, WatermelonDB |
| Safe retry | The reply can be lost after the server saved | Todoist (command UUID), Replicache (`lastMutationID`), WatermelonDB (create means upsert) |
| Server-issued opaque cursor | "What changed since last time" | Todoist, Google Calendar, Microsoft Graph, CalDAV, JMAP, CloudKit, Evernote |
| Deletion markers | A missing row cannot be told apart from a row never seen | All of the above |
| "Your cursor is no longer valid" | Servers do not keep history forever | Google 410, Graph 410, JMAP `cannotCalculateChanges`, CalDAV `valid-sync-token`, Evernote `fullSyncBefore` |
| Server is the final arbiter | One place decides, so all devices converge | Figma, Linear, Evernote, Todoist |

Evernote's published protocol is the closest match to our problem. Its stated requirements are ours: client and server, any local storage, both full and incremental sync, unreliable networks, no global lock. It keeps one update counter per account and stamps every changed object with it. The client keeps a dirty flag per object. It says it does not keep "a fine-grained transaction log", and that the server is "the ultimate arbiter of the state of the account" [Evernote].

### 2.2 Where they differ

| Product | Cursor | Upload | Conflict unit | Winner | Told to the user |
| --- | --- | --- | --- | --- | --- |
| Todoist | opaque `sync_token` | commands with UUIDs, up to 100 per request | field | last write to reach the server, "without an error" | nothing documented |
| Google Calendar | opaque `syncToken` | one request per change, optional `If-Match` | record, or field with patch | last write, or 412 if the client asked for the check | app decides |
| Google Tasks | `updatedMin` timestamp | one request per change | not documented on the page I read | not documented there | app decides |
| Microsoft Graph | opaque `deltaLink` | ordinary REST calls | not covered by the delta page | not covered there | app decides |
| CalDAV | opaque `sync-token` | whole item with etag | record | client is told and must merge | app decides |
| JMAP | opaque state string | batch, property-level patches, optional `ifInState` | property | last write, or `stateMismatch` if asked | app decides |
| CloudKit | opaque change token | batches of up to 250 records | record, with ancestor supplied | client merges and saves again | Apple: most errors "don't require action" |
| Firestore | managed by the SDK | managed queue | document | "last write wins" | nothing |
| CouchDB | update sequence, saved as a checkpoint | batches of revisions | whole document | none: concurrent edits stay as "conflict revisions" | app decides |
| Evernote | account counter | one object at a time | object, field by field "if possible" | client merges after download | only if it cannot merge |
| Anki | collection counter | chunks | record | newer modification time, only when both changed | asks "upload or download" for changes it cannot merge |
| WatermelonDB | server time or counter | one transactional batch | column | local changed columns win on the client, then upload is retried | nothing |
| Linear (reverse engineered) | global `lastSyncId` | persisted transactions | property | last to reach the server | rollback if rejected |
| Figma | live connection | property changes | property | last value sent to the server | nothing |
| Bitwarden | account revision date | one request per change | record | not checked | "Sync now" button |
| Standard Notes | timestamp token | batch of encrypted items | whole item | keeps both as copies | a duplicated note |
| Things | not published | "only the smallest possible update" | not published | automatic | nothing |

Three differences matter to us.

**Record or field.** Products that let people edit structured objects from several devices moved to fields. Figma: two people changing unrelated properties of the same object do not conflict; if they change the same property, the document ends up "with the last value that was sent to the server" [Figma]. Todoist documents the same rule for its fields [Todoist].

**Who merges.** Evernote, CloudKit and WatermelonDB merge on the client. Todoist, Figma and Linear let the server order decide. For us the server is the better place. Merge code in the app lives as long as the oldest installed version. Merge code on the server can be fixed the same day.

**Whether the user is asked.** Only Anki asks, and only for structural changes it says it cannot merge. The one product that keeps both copies by default is Standard Notes, and its reason does not apply to us: its server "cannot read your note contents, so cannot automatically resolve conflicts" [Standard Notes]. Users complained about those copies ([forum 928](https://github.com/standardnotes/forum/issues/928), [desktop 672](https://github.com/standardnotes/desktop/issues/672); seen through search results, not read in full).

### 2.3 Modern sync engines are not a shortcut here

- **Replicache** is in maintenance mode, and its site points users to Zero [Replicache].
- **Zero** "does not support offline writes". While disconnected, "writes are rejected" [Zero]. That rules it out: our app must work fully without an account and without a network.
- **CKSyncEngine** and **NSPersistentCloudKitContainer** do most of this work, but only for Apple devices and iCloud accounts. We need Android and web.
- **WatermelonDB** has a good, simple protocol. Using the library would mean replacing the Drizzle and expo-sqlite layer. Its protocol document is worth following without the library.

Inference: the protocol we need is small enough to own. The risky parts are few and known (section 5), and can be tested directly (section 9).

## 3. Whole document, record delta, or operation log

### 3.1 Size of the data

Synthetic records with an envelope of kind, id, version and data. Text is random French-like words, so real data may compress a little better.

| Profile | Records | JSON | gzip |
| --- | --- | --- | --- |
| Light (1 calendar, 5 events, 10 checklist items) | 36 | 7 KB | 2 KB |
| Typical (2 calendars, 40 events, 80 items, 40 hidden) | 202 | 46 KB | 12 KB |
| Heavy (300 events, 600 items, 300 hidden) | 1,339 | 309 KB | 75 KB |
| Extreme | 9,427 | 2.2 MB | 530 KB |
| One changed record | 1 | 0.25 KB | n/a |

The profiles are my guesses, not measured usage. The conclusion holds across them: a full download is cheap for nearly everyone.

### 3.2 What loses edits

The model has one user, three devices, random edits, creations and deletions. Half of all steps are half a network round trip, so edits happen while requests are in flight. One request in ten is lost, and so is one reply in ten. Every edit writes a unique value, so I can check which one survived.

It is far more hostile than real life. **The percentages compare designs. They do not predict how often a student loses an edit.** All variants converged: every device agreed with the server at the end. Agreement is not the same as keeping the right value.

| Design | Runs with a wrong result | Newer edit replaced by an older one | Edit never reached the server |
| --- | --- | --- | --- |
| **Changed fields, frozen batch, batch id** | **0%** | 0 | 0 |
| **Same, but always downloading everything** | **0%** | 0 | 0 |
| No memory of batch ids | 9.6% | 536 | 0 |
| One generation number per record | 26.4% | 1,589 | 0 |
| Batch rebuilt on retry instead of frozen | 29.8% | 1,856 | 0 |
| Whole document uploaded | 84.1% | 15,000 | 2,595 |
| Whole record uploaded | 95.6% | 16,561 | 0 |
| Reply clears the unsent flag without checking | 96.3% | 0 | 19,151 |
| Download overwrites unsent local edits | 98.7% | 3,125 | 37,028 |

5,000 runs each, between 133,000 and 143,000 surviving fields checked per variant (57,180 for whole document, because that design also deleted records other devices had just created).

My first version of the recommended design scored 26.4%. It copied the generation pattern from our notification code. If a user changes a colour, the change is sent, and they then change the title before the reply arrives, the record stays marked as unsent. The next upload sends the colour again and can overwrite a newer colour from another device. The fix is to move sent changes out of the unsent set when the batch is frozen, so later edits start a new, smaller set.

### 3.3 Comparison

| | Whole document | Record delta (recommended) | Operation log |
| --- | --- | --- | --- |
| Upload | the full state | changed fields | each action, in order |
| Download | the full state | records changed since the cursor, or everything | new operations, or a snapshot plus the tail |
| Two devices edit different things | one side is lost, unless the client merges against a saved base | both kept | both kept |
| Deletions | item missing from the document | marker | an operation |
| Retry safety | natural for the same content, unsafe after another write | batch id | operation id |
| Old app version | drops fields it does not know when it writes back | cannot touch fields it does not send | server must replay old operation formats forever |
| Server can use the data | poorly | yes | only after folding it |
| History and undo | no | no | yes |
| Growth | none | small markers | needs compaction |
| Real users | Bitwarden downloads a full vault when the revision date changes; Replicache's "reset" strategy | Todoist, Evernote, Google, JMAP, CloudKit | Actual Budget, Linear internally |

**Whole document.** Replicache says its reset strategy is not usually recommended, but "works if your data changes infrequently or is very small" [Replicache reset]. That describes our download. Bitwarden does the same: it asks for the account revision date and fetches everything only if it moved [Bitwarden source]. For uploads, the honest alternative is whole document plus `If-Match`: on a 412, download, merge three ways against a saved base, and retry. It works at this size. I rank it second because the merge then lives in every installed client, and because an old client silently removes fields it does not understand.

**Operation log.** It earns its cost when you need history, collaborative undo, or operations that do not reduce to "set this field". We have none of these. Actual Budget stores every mutation, and its documentation notes that this makes files grow, and that a sync reset is how they are compacted [Actual].

**Record delta** is a batch of field changes that the server folds straight into rows. We keep the useful half of an operation log and drop the storage.

### 3.4 Delta download is an optimisation

A full download works with the same upload rules, as the second row of the results shows. So the contract should let the server choose. The client handles two cases:

- `full: false`: apply these records;
- `full: true`: apply these records, then remove local records that are missing from the list, unless the server has never confirmed them.

The team can ship with the server always answering `full: true`, and add the delta query later without an app release. My preference is to build both at once, because the delta is one `WHERE version > $cursor`. The choice stays reversible either way.

## 4. Conflicts

### 4.1 Eight rules

1. **Arrival order decides.** The last change to reach the server wins.
2. **The unit is a field.** Changes to different fields of one record both survive.
3. **Fields that only make sense together are one field.** Start and end time are sent as a pair.
4. **Deletion is final.** A later edit to a deleted record is ignored. Undo is an explicit restore.
5. **Natural-key records are reset, not deleted.**
6. **On screen, an unsent local edit beats an incoming value** for that field, until it has been sent.
7. **Two things created on two devices stay two things.** The one exception is a subscription to the same feed.
8. **First sign-in: the account wins on a direct clash, and everything else is combined.**

### 4.2 Where each rule comes from

| Rule | Support |
| --- | --- |
| 1 | Figma: "we don't need a timestamp because the server can define the order of events". Todoist: "the last one wins, and the earlier change is overwritten without an error". Linear uses the same rule according to the reverse-engineering study, which carries a quote from its CTO |
| 2 | Figma (per property), Todoist (per field), WatermelonDB (per column), JMAP (property patches) |
| 3 | Figma stores parent and position "as a single property so they update atomically" |
| 4 | Todoist returns `ITEM_NOT_FOUND`, a terminal error, for commands on missing items. Figma: objects "cannot automatically be brought into existence by writing a property", and undoing a delete means the client restores all properties. Against: Apple's sample re-uploads the record |
| 5 | My inference, from rule 4 and how our keys work |
| 6 | Figma: "discard incoming changes from the server that conflict with unacknowledged property changes". Linear calls it rebasing. WatermelonDB: locally changed columns are applied on top of the remote version |
| 7 | Evernote handles duplicate names by merging or renaming. For ordinary records every protocol treats different ids as different things |
| 8 | Judgement. Apple's sample uploads all local data on sign-in, which gives the combination. The tie rule is mine |

### 4.3 The weak spot of arrival order

A phone goes offline on Monday and renames an event. On Wednesday the user renames the same event on the web. On Friday the phone reconnects, and Monday's title wins.

Alternatives:

| Option | Fixes it | Cost |
| --- | --- | --- |
| Accept it | no | none; this is what Todoist and Figma do |
| Compare device timestamps | yes, if both clocks are right | a wrong clock wins or loses every conflict, silently and for good |
| Refuse stale edits by comparing versions | yes | the offline edit is the one lost, and it is usually the one in the user's hand |
| Keep both copies | yes | duplicates the user has to clean up |

There is real disagreement in the sources. Android's guidance describes last write wins with timestamps attached by devices, and Anki compares modification times. I still recommend accepting arrival order:

- It needs the same person, the same field of the same record, a device that stayed offline or closed for that long, and an edit made elsewhere in between.
- Our app uploads seconds after an edit, so the window is normally short.
- The loss is one title or colour, and the user can see it and fix it.
- Our own code already rejects device clocks for the activity read marker, because both failure modes are silent (`mobile/src/db/schema.ts:288-295`).

Make the choice measurable. Each change carries the record version it was based on. When the server overwrites a field changed after that version, it increments a counter, with no content logged. After a few months we will know whether this ever happens.

### 4.4 Rules per entity

| Entity | Identity | Fields merged separately | Delete | Notes |
| --- | --- | --- | --- | --- |
| Calendar subscription | client UUID | alias, colour, visible | yes | token never changes after creation; same feed merges (4.6) |
| Personal event | client UUID (`uid`) | title, colour, **start and end together**, location, description | yes, with its checklist items | the app writes the whole row today, so it must work out which fields changed |
| Checklist item | client UUID | content, checked, position | yes | `eventUid` never changes after creation |
| Subject customisation | normalised title | custom title, colour, emoji, note | no, reset to null | the server recomputes the key |
| Hidden event | `uid:<uid>` or `name:<title>` | `hidden` true or false | no | replaces the blob |
| Exam override | `uid:<uid>` or `subject:<key>` | one value: forced, dismissed or auto | no | one value cannot be both forced and dismissed |
| Setting | setting name | value | no | only settings that make sense on every device |

Two notes on the keys:

- Hidden, exam and checklist records refer to feed event ids. Those come from the feed, or from a hash of title and start time when the feed has none (`server/src/modules/fetch/pipes/generate-uid-pipe.ts:6-20`). They match across devices, even when the same feed was imported under two tokens. For feeds without ids, moving a class changes its id and detaches the record. That problem exists today, and sync neither fixes nor worsens it.
- `subject_overrides` deletes the row when nothing is customised (`mobile/src/features/subject-customization/data/repository.ts:64`). With sync it has to send nulls instead.

### 4.5 Worked examples

"P" is the phone, "W" is the web, "S" is the server.

**A. Different fields.** P changes the colour of an event offline. W changes its title. P reconnects and sends only the colour. S has both changes. With whole-record upload, P's old title would have replaced W's new one.

**B. Same field.** P sets the title to "Partiel", W sets it to "Examen". P arrives first, W second. S keeps "Examen", and P shows it after its next sync. Nobody is told.

**C. Lost reply.** P sends title "A" in batch 71. S saves it, and the reply is lost. W sets the title to "B". P retries batch 71. S recognises the id, changes nothing, and returns "B". Without the batch id, the older "A" would replace "B".

**D. Edit while sending.** P sends colour red in batch 72. Before the reply, the user types a new title. The colour is in the frozen batch and the title is in the new unsent set. The reply arrives with server values, P keeps its unsent title on screen, and the next batch contains only the title.

**E. Start and end.** An event runs 10:00 to 11:00. P moves it to 14:00 to 15:00. W extends the end to 12:00. If the fields merged separately, S could hold 14:00 to 12:00. As a pair, the result is one person's full choice: 14:00 to 15:00, or 10:00 to 12:00.

**F. Delete against edit.** P deletes an event. W, not yet synced, edits its note. Whichever arrives first, the event ends up deleted. W's edit is dropped and the event disappears from W.

**G. Undo.** P deletes a checklist item, the deletion syncs, then the user taps Undo within the 5 second window. Today the app puts the item back "exactly as it was (same uuid, order and dates)" (`mobile/src/features/tasks-hub/data/hooks.ts:251-254`). A plain re-creation would hit rule 4 and be ignored, so Undo must send the full record with `restore: true`. If the deletion has not been sent yet, Undo just removes it from the unsent set.

**H. Hidden events.** P hides event X, W hides event Y. As two records, both stay hidden. As today's single blob (`mobile/src/features/hidden-events/data/types.ts:11-14`), one of them comes back.

**I. Checklist order.** The list is A, B, C. P drags C to the top while W adds D at the end. With integers, P rewrites the order of every row (`mobile/src/features/event-checklists/data/repository.ts:67-77`), and D's number clashes with an existing one. With fractional strings, P changes only C, D gets its own string, and nothing clashes. If two devices insert at the same spot they may produce the same string, so sort by position, then by id.

**J. Reset against customise.** P resets "Analyse" while W sets its emoji. Reset sends null for four fields. If W arrives last, the emoji stays and the rest is reset. If P arrives last, everything is reset. Later customisation still works, because the key was never marked deleted.

**K. Exam override.** P marks a class as an exam, W dismisses it. With one value, the last to arrive wins. With today's four lists (`mobile/src/features/calendar/data/exam-overrides.ts:29-34`), a careless merge would put the class in both. The earlier strategy proposed asking the user (`docs/local-cloud-sync-sharing-strategy.md:125`). One tap fixes a wrong exam flag, so I would not ask.

### 4.6 First sign-in and duplicates

**Order of work on first sign-in.** Download everything, merge locally, then upload what is left:

1. For a record that exists on both sides, keep the account's value for every field it has set. Fill its empty fields from the device.
2. For a record only on the device, mark it as an unsent creation.
3. Upload. If the account had already deleted one of those records, the server ignores the creation (rule 4) and answers with the deletion marker, and the device removes it.

Why the account wins ties: the likely case is someone signing in on a second device they have barely customised. Plain arrival order would let that device's stray colour replace a carefully set one.

**Cloned devices.** After an iCloud or Android restore, two phones hold the same ids. Matching by id merges them cleanly. The earlier strategy gives colliding records new ids to "preserve both as separate copies" (`docs/local-cloud-sync-sharing-strategy.md:124`). That would create visible duplicates for the people who did the most ordinary thing, which is buying a new phone. I recommend dropping that rule.

**The same feed imported twice.** Creating a calendar mints a new token per import, with no check on the URL (`server/src/modules/calendar-sync/services/calendar-sync.service.ts:66-74`). After sign-in, a student who imported the same link on phone and web would see every class twice. The server already knows the feed URL (`server/src/modules/calendar/models/calendar.entity.ts`, `url`). When a new subscription points to a feed the account already has, the server should keep the existing one and answer `merged`, with the id to use. Evernote has this exact step: if the server "replies with a GUID for the tag that is different than requested, then change the local tag's GUID to match" [Evernote]. The device then re-registers its notification subscription with the surviving token.

**Two identical personal events typed on two devices** stay as two. Guessing that they are the same is riskier than one manual delete.

**Signing in to a different account.** If the user chose to keep data at sign-out, that data now belongs to nobody. Same account again: normal first sign-in. Different account: ask whether to add this device's data to it. The user has just acted, so this is not a nudge.

### 4.7 What can still be lost

- One of two edits to the same field.
- An edit to something deleted elsewhere.
- One version of a long note or description, if both devices changed it before syncing.

The last one is the only case where bigger products invest more. Notion moved offline pages to a CRDT for rich text, and Things built a dedicated format for notes. Our descriptions are short and plain. If long notes become a feature, revisit this for that one field.

## 5. Known traps and their standard fixes

**Trap 1. The cursor skips rows.** Transaction A takes number 1, B takes number 2, B commits first. A reader sees 2, moves its cursor to 2, and never sees 1. Replicache says of `last-modified` cursors: "This can't be done correctly, and we strongly advise against trying" [Replicache global]. I reproduced it:

| Cursor | First read saw | Second read saw | A lost |
| --- | --- | --- | --- |
| Postgres sequence | B | nothing | yes |
| `updated_at = now()` | B | B again | yes |
| Per-user counter with row lock | nothing (B was waiting for A) | A, then B | no |

The second line shows another problem. B came back because a JavaScript `Date` keeps milliseconds while Postgres keeps microseconds.

Our server has already met this. The notification fan-out reads only up to 60 seconds ago because a row "only becomes visible at COMMIT" (`server/src/modules/notification-pipeline/repositories/notification-outbox.repository.ts:20-25`). A lag is acceptable for notifications. For sync it would mean pulling to refresh and not seeing your own edit.

*Fix:* `UPDATE sync_space SET version = version + 1 WHERE user_id = $1 RETURNING version`, in the same transaction as the writes. The row lock makes one user's uploads wait for each other. Other users are not affected. Replicache rates this strategy at about 50 uploads per second per space, assuming 20 ms each. I measured 48 per second for one user with 8 writers on a laptop. One student needs far less than one.

*Two details.* On a download, read the version before the rows, or use one snapshot (`REPEATABLE READ`). Reading rows first and the version second brings the bug back. And do not split one upload's records across two pages with a cursor between them, since they share a version. At our size, do not page at all.

**Trap 2. Device clocks.** They are wrong, and users change them. *Fix:* never order anything by them. Store server time for display.

**Trap 3. The lost reply.** Example C. *Fix:* a batch id, stored in the same transaction as the writes. Todoist remembers command ids for at least 14 days. Keep ours 90 days, together with the results, so a retry gets the same answer. If an id is forgotten, the damage is limited to one stale field. A sister app shows the cost of not having one: for notes, it has to refetch the conversation and guess whether the first attempt landed (`<sister-app>/packages/mobile/src/features/conversation/queries/send.ts:91`).

Use a random UUID, not a per-device counter. After a phone restore, two devices share the same counter, and the second one's edits would be taken for repeats and dropped.

**Trap 4. Edits made while sending.** Example D. *Fix:* freeze and move. The current runtime compares one generation number (`mobile/src/features/notifications/data/notification-sync-runtime.ts:125-131`), which is right for its single value and wrong for records with several fields.

**Trap 5. Deletion markers cleaned too early.** A device that was away for longer brings deleted things back. Published limits vary: JMAP asks servers to cover 30 days, CalDAV mentions 3 weeks, and Graph tokens for directory objects last 7 days. *Fix:* keep markers until the account is deleted, and erase their content at once. Even then, support `full: true`, and never treat a clean local record missing from a full list as new. Delete it.

**Trap 6. One bad change blocks everything.** WatermelonDB warns: "You don't want a bug 5 versions ago to create a persistently failing sync." *Fix:* judge each change separately. The app sets a rejected change aside, keeps the local value, reports the error, and carries on.

**Our validation makes this trap worse.** The global pipe uses `forbidNonWhitelisted: true` (`server/src/config/configure-main-app.ts:26`), so one unknown field returns 400 for the whole request. The sync endpoint needs its own per-record validation that ignores unknown fields.

**Trap 7. Request size.** The Express JSON parser defaults to 100 KB [body-parser], and I found no higher limit configured. A heavy user's first upload is about 300 KB. *Fix:* send at most 200 changes per batch, and set a limit of 1 MB on this route. For comparison, CloudKit caps a batch at 250 records and Todoist at 100 commands and 1 MiB.

**Trap 8. Restoring a phone backup brings back old sync state.** An old unsent change could be sent weeks later and overwrite newer data. *Fix:* tie the local sync state to the session, and keep the session in secure storage that does not travel. On iOS, use an entry marked `THIS_DEVICE_ONLY`, which "is not migrated to a new device when restoring from a backup" [Expo SecureStore]. The default setting does not say this. On Android, SecureStore data cannot be decrypted after a restore and must be excluded from backup. If session and sync state do not match, treat it as a first sign-in. `expo-secure-store` is not in `mobile/package.json` today.

**Trap 9. Restoring the server from a backup.** Clients then hold cursors from the future. Evernote's `fullSyncBefore` exists partly for "a serious server issue that would invalidate client USNs". *Fix:* put an epoch id next to the version. If it changed, clients run the first sign-in merge, not a plain full sync, which would delete whatever the backup had lost.

**Trap 10. Partly applied downloads.** The app is killed between saving rows and saving the cursor. *Fix:* one SQLite transaction for rows, cursor and cleared batch. That is not possible while hidden events and exam overrides live in MMKV, which is another reason to move them to SQLite.

**Trap 11. Changing account on one device.** Apple's sample deletes local data on sign-out and on account switch, and re-uploads it on sign-in. CKSyncEngine also drops pending changes on an account change. *Fix:* cursor, unsent changes and frozen batch belong to one account, and are cleared when it changes. The owner's question at sign-out decides the fate of the data itself. If there are unsent changes, try one last upload first and say so if it fails.

**Trap 12. "Remove from this phone" deletes the calendar for everyone.** Removing a calendar today queues `POST /v1/calendars/delete` (`mobile/src/features/calendar-sources/data/user-calendars/actions.ts:40`), which "hard-deletes a calendar and all of its stored content" (`server/src/modules/calendar/controllers/calendar-v1.controller.ts:72`). If the sign-out clean-up reuses that path, it destroys the calendar on the user's other devices. *Fix:* sign-out clears local rows only. For a signed-in user, removing a calendar syncs a deletion, and the server decides whether the calendar itself can go.

**Trap 13. Two browser tabs.** Both read and write the same local storage and send at the same time. *Fix:* one tab syncs at a time (Web Locks), and the others reload on the storage event. Batch ids keep mistakes harmless.

**Trap 14. The two clients normalise a subject title differently.** They then create two records for one subject. *Fix:* the server recomputes the key from the raw title and answers with the key to use. Both clients run the same test fixtures.

## 6. The shape I recommend

This is a sketch to make the rules concrete. Table design and module layout belong to other lenses.

### 6.1 Contract

```
POST /v1/sync
{
  "schema": 3,
  "cursor": "…" | null,
  "batch": null | {
    "id": "uuid",
    "changes": [
      { "kind": "personalEvent", "id": "…", "base": 41, "set": { "title": "Partiel" } },
      { "kind": "personalEvent", "id": "…", "base": 40, "set": { "time": { "startsAt": "…", "endsAt": "…" } } },
      { "kind": "checklistItem", "id": "…", "delete": true },
      { "kind": "checklistItem", "id": "…", "restore": true, "set": { …all fields } },
      { "kind": "hidden", "id": "uid:…", "set": { "hidden": true } }
    ]
  }
}

200
{
  "cursor": "…",
  "full": false,
  "records": [ { "kind": "…", "id": "…", "version": 42, "data": { … } },
               { "kind": "…", "id": "…", "version": 42, "deleted": true } ],
  "results": [ { "kind": "…", "id": "…", "status": "rejected", "code": "TITLE_TOO_LONG" },
               { "kind": "…", "id": "…", "status": "merged", "into": "…" } ]
}
```

- `set` creates the record if the id is new and updates it otherwise. There is no separate "create" that can fail because the record exists. WatermelonDB requires the same of its servers.
- `results` lists only exceptions.
- The device's own changes come back in `records`. That is harmless, and it delivers any value the server corrected.
- One round trip does both halves. Upload is applied first, so the reply already reflects it.

### 6.2 Server, in one transaction

1. Lock the user's `sync_space` row.
2. Insert the batch id. If it exists, skip to step 5 and reuse the stored results.
3. Validate and apply each change by the rules in 4.1. Stamp changed records with the new version.
4. Deleting a personal event also marks its checklist items as deleted.
5. Read records with `version > cursor`, or everything if the cursor is null, unknown or from another epoch.

### 6.3 Client

State in SQLite: `sync_unsent (kind, id, field)`, `sync_batch` (at most one row, the frozen request), and `sync_state` (account, session, cursor, epoch, schema, last success). Each synced row also keeps the last server version it was seen at. An empty version means "the server has never confirmed this record", which is how a full sync tells a new record from one deleted elsewhere. Evernote's client rules use the same test.

- **On edit:** write the row and its `sync_unsent` entries in one transaction, inside the repositories that already own the writes. When signed out, skip the entries.
- **On sync:** if `sync_batch` is empty and there are unsent entries, build the batch, save it, and delete those entries, in one transaction. Send it.
- **On reply:** in one transaction, apply records except fields present in `sync_unsent`, handle results, delete `sync_batch`, and save the cursor.
- **On failure:** leave `sync_batch` alone and send the same bytes later.
- **One sync at a time.** If something changed meanwhile, run again.
- **To force a full sync,** send `cursor: null`. Do this after a schema upgrade, once a week, and from "Sync now".

### 6.4 Reuse from the repo

| Need | Already there |
| --- | --- |
| Client ids | `mobile/src/db/id.ts` (UUID v4) |
| Online and foreground signals | `mobile/src/api/query-managers.ts:34-51` |
| Foreground cooldown, ignoring `inactive` | `mobile/src/features/calendar/data/sync/startup.ts:7,20-29` |
| Permanent or temporary error | `isPermanentClientError`, `mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts:39-47` |
| Retry steps, cancellation, status states | `mobile/src/features/notifications/data/notification-sync-runtime.ts` |
| Noticing local writes | `mobile/src/db/table-changes.ts`, `mobile/src/db/live-query.ts` |
| Row lock on a cursor | `notification-outbox.repository.ts:49` |

I found no shared sync code in nest-shared, mobile-shared or frontend-shared (searched by keyword, not read in full).

## 7. When to sync, and what happens when it fails

### 7.1 Triggers

| Trigger | Use it | Detail |
| --- | --- | --- |
| App launch | yes | after the first screen, never blocking it |
| Return from background | yes | at most every 5 minutes, sooner if something is unsent |
| Network returns | yes | only if something is unsent or the last sync failed |
| After a local edit | yes | wait about 2 seconds so typing is grouped |
| App goes to background | yes | send what is unsent, best effort; the batch id makes an interrupted request safe |
| Pull to refresh | yes | same gesture as the timetable refresh; the only trigger that shows an error |
| Web tab becomes visible | yes | same cooldown as the phone |
| Silent push | not now | Apple: low priority, not guaranteed, no more than "two or three per hour", dropped after a force quit. Google: such messages "may be delayed or throttled" |
| Background task | not now | Android minimum 15 minutes; on iOS the system "typically runs background tasks during specific windows, such as overnight"; stops if the user kills the app |

Consequence for class reminders and widgets: an edit made on the web reaches the phone when the phone app is next opened. If a stale reminder matters, a silent push is a later addition, with foreground sync still doing the real work.

### 7.2 Failures

| Failure | Action |
| --- | --- |
| No network, timeout, 5xx | keep the batch; retry after 1, 5 and 30 seconds with some randomness, then wait for the next trigger |
| 429 or 503 with `Retry-After` | wait as told |
| 401 | refresh the session; if that fails, stop, keep everything, and show "Sign in again" in settings only |
| Rejected record | set it aside until the user edits it again; keep the local value; report the code, not the content |
| 413 | split the batch under a new id; safe because nothing was applied |
| App too old | stop syncing and keep working locally |
| Any other 4xx | stop retrying, report, and try again at the next launch |

Todoist, JMAP and CouchDB agree on the main point: a client error is final, and repeating it does not help. Google's batch guidance is also to retry only what failed.

## 8. Living with old app versions

**Observed.** I found no minimum-version check in `mobile/src` or `server/src`. Over-the-air updates only reach builds with the same fingerprint (`mobile/app.config.ts:185-189`), so old versions will stay in use.

Rules:

1. **Only add.** CloudKit enforces this: once in production, record types and fields "are immutable and exist for all time". Never rename a field or change its meaning.
2. **Server first.** Zero documents the order: add on the server before clients use it, and remove from clients before the server drops it.
3. **The server ignores fields it does not know, and never deletes fields a client did not mention.** Changed-field uploads give the second half for free.
4. **Clients ignore unknown kinds and fields.** That leaves a gap: after an update, the new field is missing locally because the cursor has already passed it. WatermelonDB has a dedicated "migration sync" for this. At our size, ask for a full sync when `schema` goes up.
5. **New enum values need a fallback** on old clients.
6. **Keep a way to say "too old".** Replicache has `VersionNotSupported`. Build the answer and its handling in the first release, because it cannot be added to old versions later. The app keeps working and only sync pauses.

## 9. What the user sees, and what to test

### 9.1 User-facing behaviour

- No conflict message, ever.
- Settings, only when signed in: "Synced 5 minutes ago", "Changes waiting for a connection", or "Sync paused", with a reason and one action.
- A "Sync now" button. Bitwarden has one, and Evernote's protocol asks clients to offer a manual full sync. Ours can do a full one every time.
- No badge or toast for background failures. This matches the silent startup failure rule in `startup.ts:20-23`.
- If changes have been waiting for more than a week while online, say so on that same line. That is a bug, and the user should not find out by losing a phone.
- Text being edited is not replaced under the cursor. Incoming values for an open form apply when it closes.

### 9.2 Tests that matter

1. A randomised model test like the one in the appendix, run against the real client and server code. It found a flaw in my design that I had missed by reasoning.
2. Two concurrent transactions for one user on real Postgres, with the first committing last.
3. The same batch sent twice, at the same time and later, with another device's write in between.
4. App killed at each step of 6.3.
5. An old client against a new server, and a new client against an old one.
6. A restored backup, with and without a session.
7. A full sync while there are unsent creations, edits and deletions.

### 9.3 What would be over-engineering

| Idea | Why not here |
| --- | --- |
| CRDT library | Solves merging without a central server, and character-level text. We have a server and short strings. Figma skipped true CRDTs because its server is the authority |
| Operational transforms | Figma: "unnecessarily complex" for its needs, which are larger than ours |
| Logical or vector clocks | They order events without a server |
| Stored operation log | No history feature needs it |
| Per-client record of what was sent (Replicache row versions) | Needed for partial sync and permissions between users; sharing is out of scope |
| Websocket or live updates | The owner does not want real time |
| One row per device on the server | Batch ids do the job; a device list can come later for display |
| Conflict dialogs, merge preview, full merge undo with server snapshots | None of the consumer products I studied does this for ordinary fields; section 4.2 of the strategy proposes it, and it is likely more work than sync itself |
| A new hosted service | Two or three Postgres tables are enough |

## 10. What I could not check

- **Things.** Its protocol is unpublished. I only have its marketing page and engineering posts.
- **Linear.** Details come from a third-party reverse-engineering study, not from Linear's documentation.
- **Todoist's app behaviour.** I read the API documentation. I did not find a help page on conflicts.
- **Firestore ordering.** Its page says "last write wins". That "last" means arrival at the server is my inference.
- **Bitwarden's conflict handling** for one item edited on two devices.
- **Real usage.** I have no data on how many records students have, or how many use two devices.
- **Postgres 14.** The race was run on 19 beta.
- **The feed merge.** I did not check how often two imports of one school timetable have an identical URL. Some schools may put a session or date in the link.
- **Two entries in the Doze documentation** describe a newer FCM message API. I quote its advice on data sync, but did not check what our Firebase version supports.

## What would change my mind

- **Arrival order:** if the overwrite counter shows real clashes, for example more than 1 in 1,000 uploads, add a version check for the affected fields.
- **Delta download:** if the team wants the smallest first release, ship full downloads only. The contract does not change.
- **No operation log:** if the owner wants history, "restore yesterday", or shared editing.
- **No CRDT:** if personal events gain long notes edited on several devices.
- **Owning the protocol:** if another lens finds a maintained, self-hostable engine that accepts offline writes, works with expo-sqlite and web, and lets our server validate changes. It would have to beat roughly one endpoint and three client tables.
- **No silent push:** if stale reminders after a web edit turn out to matter.
- **Account wins at first sign-in:** if students typically set up the phone fully, create the account on the web, and only then sign in on the phone.

## Open questions

| Question | My default |
| --- | --- |
| Is it acceptable that a late offline edit can replace a newer one on the same field? | Yes, and count how often it happens |
| Does a deletion always beat an edit made elsewhere? | Yes |
| At first sign-in, who wins if both sides customised the same subject? | The account |
| Can hidden events, exam overrides and checklist order change shape in the standalone release, before sync? | Yes. It is the most useful preparation, and it makes the later migration smaller |
| When a different account signs in on a device with kept data, do we ask? | Yes, once, at that moment |
| How long are deletion markers kept? | Until the account is deleted, without content |
| Which settings follow the user? | Language, theme and view choices stay on the device. Weekend display may sync. Decide in the product lens |
| Does removing a calendar while signed in remove it everywhere? | Yes. The confirmation text should say so |
| Is there a cap on records per account? | 10,000, as abuse protection |

## Sources

All checked 2026-12-23.

**Product and protocol documentation**
- [Todoist] https://developer.todoist.com/api/v1/ (sync, command UUID, concurrent edits, response errors)
- Google Calendar: https://developers.google.com/workspace/calendar/api/guides/sync , https://developers.google.com/workspace/calendar/api/guides/errors , https://developers.google.com/workspace/calendar/api/guides/version-resources
- Google Tasks: https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/list
- Microsoft Graph: https://learn.microsoft.com/en-us/graph/delta-query-overview , https://learn.microsoft.com/en-us/graph/delta-query-events
- CalDAV and WebDAV sync: https://www.rfc-editor.org/rfc/rfc6578
- JMAP: https://www.rfc-editor.org/rfc/rfc8620 (sections 5.2 and 5.3)
- CouchDB: https://docs.couchdb.org/en/stable/replication/protocol.html
- Kinto: https://docs.kinto-storage.org/en/stable/api/1.x/timestamps.html
- [Evernote] "Evernote Synchronization via EDAM", v1.0.6, 2013: https://dev.evernote.com/media/pdf/edam-sync.pdf
- IETF Idempotency-Key draft (November 2026 version): https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/

**Sync engines**
- [Replicache] https://replicache.dev/ ; [Replicache reset] https://doc.replicache.dev/strategies/reset ; [Replicache global] https://doc.replicache.dev/strategies/global-version ; https://doc.replicache.dev/strategies/per-space-version ; https://doc.replicache.dev/reference/server-push
- [Zero] https://zero.rocicorp.dev/docs/connection#offline ; https://zero.rocicorp.dev/docs/schema
- WatermelonDB: https://watermelondb.dev/docs/Sync/Backend , https://watermelondb.dev/docs/Sync/Frontend , https://watermelondb.dev/docs/Sync/Limitations , and `src/sync/impl` in its repository
- Fractional indexing: https://github.com/rocicorp/fractional-indexing

**Platforms**
- CKSyncEngine: https://developer.apple.com/documentation/cloudkit/cksyncengine-5sie5 ; Apple's sample: https://github.com/apple/sample-cloudkit-sync-engine
- Core Data with CloudKit: https://developer.apple.com/documentation/coredata/creating-a-core-data-model-for-cloudkit , https://developer.apple.com/documentation/coredata/syncing-a-core-data-store-with-cloudkit
- iOS background pushes: https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app
- Android offline-first: https://developer.android.com/topic/architecture/data-layer/offline-first ; Doze: https://developer.android.com/training/monitoring-device-state/doze-standby
- Firestore offline: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- Expo background task: https://docs.expo.dev/versions/latest/sdk/background-task/ ; [Expo SecureStore] https://docs.expo.dev/versions/latest/sdk/securestore/ ; notifications: https://docs.expo.dev/push-notifications/what-you-need-to-know/

**Engineering posts and source code**
- [Figma] https://www.figma.com/blog/how-figmas-multiplayer-technology-works/
- Notion: https://www.notion.com/blog/how-we-made-notion-available-offline
- Linear, third-party study: https://github.com/wzhudev/reverse-linear-sync-engine
- Things: https://culturedcode.com/things/cloud/ , https://www.swift.org/blog/how-swifts-server-support-powers-things-cloud/
- Anki: https://github.com/ankitects/anki (`rslib/src/sync/collection`), and the syncing page of its manual
- [Bitwarden source] `default-sync.service.ts` in https://github.com/bitwarden/clients ; https://bitwarden.com/help/vault-sync/
- [Standard Notes] https://standardnotes.com/help/33/how-do-i-clear-duplicates ; `SaveItems.ts` in https://github.com/standardnotes/server
- [Actual] https://actualbudget.org/docs/getting-started/sync/
- Postgres: https://www.postgresql.org/docs/current/functions-sequence.html , https://www.postgresql.org/docs/current/functions-info.html
- [body-parser] https://github.com/expressjs/body-parser

## Appendix: the model

Node 24, no dependencies, about 15 seconds. Run with `node model.mjs`. It covers rules 1, 2, 4 and 6, batch ids, and both download modes. It does not cover restore, first sign-in, natural keys, account changes or real storage.

```js
// Model of one user, N devices, one server. Random schedules with offline gaps, lost requests, lost acks,
// edits made while a push is in flight. Every user edit writes a globally unique value, so the winner can be audited.
const rng = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const FIELDS = ["title", "color", "note"]
function run(seed, cfg) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)]
  let val = 0, batchNo = 0, arrival = 0
  const srv = { v: 0, rec: new Map(), batches: new Set() }
  const firstArrival = new Map(), edits = []
  const devs = Array.from({ length: cfg.devices }, (_, i) => ({ i, rows: new Map(), dirty: new Map(), inflight: null, resp: null, cursor: 0, last: new Map() }))
  const note = (id, f, value) => { const k = `${id}|${f}|${value}`; if (!firstArrival.has(k)) firstArrival.set(k, ++arrival) }
  const edit = (d, id, f, op = "patch") => {
    const row = d.rows.get(id), value = ++val
    row[f] = value
    const e = d.dirty.get(id) ?? { op, fields: new Set(), gen: 0 }
    e.fields.add(f); e.gen++; d.dirty.set(id, e)
    edits.push({ d: d.i, id, f, value }); d.last.set(`${id}|${f}`, value)
  }
  const make = (d) => {
    const id = `r${d.i}-${++val}`; d.rows.set(id, {}); for (const f of FIELDS) edit(d, id, f, "create") }
  const del = (d, id) => { const e = d.dirty.get(id); d.rows.delete(id); d.dirty.set(id, { op: "delete", fields: new Set(), gen: (e?.gen ?? 0) + 1 }) }
  const freeze = (d) => {
    if (d.inflight && cfg.frozen) return d.inflight
    const changes = []
    if (cfg.push === "document") { if (d.dirty.size) for (const [id, row] of d.rows) changes.push({ id, op: "create", fields: { ...row } }) }
    else for (const [id, e] of d.dirty) changes.push(e.op === "delete" ? { id, op: "delete" } : { id, op: e.op, fields: Object.fromEntries((cfg.push === "record" ? FIELDS : [...e.fields]).map((f) => [f, d.rows.get(id)[f]])) })
    const gens = new Map([...d.dirty].map(([id, e]) => [id, e.gen]))
    if (cfg.ack === "move") d.dirty = new Map() // sent changes leave the dirty set; later edits start a new, smaller one
    return (d.inflight = { id: ++batchNo, changes, gens, doc: cfg.push === "document" && gens.size > 0 })
  }
  const serve = (batch, cursor) => {
    if (!(cfg.dedupe && srv.batches.has(batch.id)) && (batch.changes.length || batch.doc)) {
      srv.v++; srv.batches.add(batch.id)
      if (batch.doc) for (const [id, x] of srv.rec) if (!x.deleted && !batch.changes.some((c) => c.id === id)) srv.rec.set(id, { deleted: true, v: srv.v, f: {} })
      for (const c of batch.changes) {
        const x = srv.rec.get(c.id)
        if (c.op === "delete") { srv.rec.set(c.id, { deleted: true, v: srv.v, f: {} }); continue }
        if (x?.deleted && !batch.doc) { x.v = srv.v; for (const [f, value] of Object.entries(c.fields)) note(c.id, f, value); continue } // delete is terminal
        for (const [f, value] of Object.entries(c.fields)) note(c.id, f, value)
        srv.rec.set(c.id, { deleted: false, v: srv.v, f: { ...(x?.f ?? {}), ...c.fields } })
      }
    }
    return { v: srv.v, full: cfg.pull === "snapshot", rows: [...srv.rec].filter(([, x]) => cfg.pull === "snapshot" ? !x.deleted : x.v > cursor).map(([id, x]) => [id, { deleted: x.deleted, f: { ...x.f } }]) }
  }
  const apply = (d, batch, res) => {
    if (cfg.ack !== "move") for (const [id, gen] of batch.gens) { const e = d.dirty.get(id); if (!e) continue
      if (cfg.ack === "blind" || e.gen === gen) d.dirty.delete(id)
      else if (e.op === "create") e.op = "patch" }
    d.inflight = null
    const seen = new Set()
    for (const [id, x] of res.rows) { seen.add(id); const e = d.dirty.get(id)
      if (x.deleted) { d.rows.delete(id); d.dirty.delete(id); continue }
      if (e?.op === "delete") continue
      const row = { ...x.f }; if (e && cfg.overlay) for (const f of e.fields) row[f] = d.rows.get(id)[f]
      d.rows.set(id, row) }
    if (res.full) for (const id of [...d.rows.keys()]) if (!seen.has(id) && d.dirty.get(id)?.op !== "create") { d.rows.delete(id); d.dirty.delete(id) }
    d.cursor = res.v
  }
  const step = (d) => { // half of a round trip at a time, so edits interleave with requests
    if (d.resp) { const { batch, res } = d.resp; d.resp = null; return apply(d, batch, res) }
    const batch = freeze(d); if (r() < cfg.loseRequest) return
    const res = serve(batch, d.cursor); if (r() < cfg.loseAck) return
    d.resp = { batch, res }
  }
  make(devs[0]); make(devs[0]);
  for (let n = 0; n < cfg.steps; n++) {
    const d = pick(devs), ids = [...d.rows.keys()], x = r()
    if (x < 0.5) step(d)
    else if (x < 0.56 || !ids.length) make(d)
    else if (x < 0.59) del(d, pick(ids))
    else edit(d, pick(ids), pick(FIELDS))
  }
  const [lr, la] = [cfg.loseRequest, cfg.loseAck]
  cfg.loseRequest = cfg.loseAck = 0
  for (let k = 0; k < 12; k++) for (const d of devs) step(d)
  cfg.loseRequest = lr; cfg.loseAck = la
  const live = [...srv.rec].filter(([, x]) => !x.deleted)
  const canon = (m) => JSON.stringify(m.map(([id, f]) => [id, FIELDS.map((k) => f[k])]).sort())
  const want = canon(live.map(([id, x]) => [id, x.f]))
  let overwritten = 0, never = 0, fields = 0
  for (const [id, x] of live) for (const f of FIELDS) { fields++
    const best = edits.filter((e) => e.id === id && e.f === f && firstArrival.has(`${id}|${f}|${e.value}`)).sort((a, b) => firstArrival.get(`${id}|${f}|${b.value}`) - firstArrival.get(`${id}|${f}|${a.value}`))[0]
    if (best && best.value !== x.f[f]) overwritten++ }
  for (const e of edits) if (devs[e.d].last.get(`${e.id}|${e.f}`) === e.value && live.some(([id]) => id === e.id) && !firstArrival.has(`${e.id}|${e.f}|${e.value}`)) never++
  const deletedByNobody = cfg.push === "document" ? [...srv.rec.values()].filter((x) => x.deleted).length : 0
  return { diverged: devs.some((d) => canon([...d.rows]) !== want), overwritten, never, fields }
}
const base = { devices: 3, steps: 160, push: "patch", pull: "delta", dedupe: true, frozen: true, ack: "move", overlay: true, loseRequest: 0.1, loseAck: 0.1 }
const variants = {
  "recommended (patch push, delta pull)": {},
  "recommended with snapshot pull": { pull: "snapshot" },
  "no batch id memory": { dedupe: false },
  "batch rebuilt on retry, new id": { frozen: false, ack: "generation" },
  "per-record generation (not per field)": { ack: "generation" },
  "ack clears dirty flag blindly": { ack: "blind" },
  "no overlay of unsent edits on pull": { overlay: false },
  "whole-record push": { push: "record" },
  "whole-document push, snapshot pull": { push: "document", pull: "snapshot" },
}
const N = 5000
for (const [name, o] of Object.entries(variants)) {
  const t = { diverged: 0, overwritten: 0, never: 0, fields: 0, bad: 0 }
  for (let s = 1; s <= N; s++) { const x = run(s * 7919, { ...base, ...o }); t.diverged += x.diverged; t.overwritten += x.overwritten; t.never += x.never; t.fields += x.fields; t.bad += x.diverged || x.overwritten > 0 || x.never > 0 }
  console.log(name.padEnd(40), "runs with a fault", (100 * t.bad / N).toFixed(1) + "%", "| diverged", t.diverged, "| newer edit overwritten by older", t.overwritten, "| edit never reached server", t.never, "| live fields", t.fields)
}
```
