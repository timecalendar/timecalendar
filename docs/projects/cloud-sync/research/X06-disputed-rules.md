# X06. The disputed sync rules under one judge

Hands-on spike, run on 2026-12-23 in one simulator, with one judge and one Postgres 14. Code and raw results: [`X06-disputed-rules/`](X06-disputed-rules/README.md).

Labels: OBSERVED = I ran it. INFERRED = my conclusion. NOT CHECKED = nobody ran it here.

## Summary

1. **Phone's memory: build F3** (a queue of field names, a random id per edit, and the ids of the edits it replaced), **and let it also send `at` and `base`**. I call that F3T. Confidence 80%.
2. **Winner rule: last typed, repaired as in A02 5.1.** Confidence 85%.
3. **F3 and F1 as proposed (arrival order) are not enough.** With arrival order both lose an accepted edit after a server restore, and both let an old value win from a copied phone once the server has forgotten its ids.
4. **F2 is a close second.** It is the only one that catches an edit made by an app version without sync. But it trusts clocks alone against copied phones, so one clock that was a day ahead is enough to bring an old value back.
5. **Every design needs the live-record count.** Without it, tables emptied by accident stay empty for ever.
6. **A02's claim holds in my runs:** 0 wrong winners in 2,800 histories with steady clocks. **A04's attack 9 is real**, but only when edits are seconds apart on a very slow network. **A03 4.1 is wrong:** without `base`, replaced values come back.
7. **The server can switch from arrival to last typed later without a new app**, if the phone sends `at` and `base` from the first version.
8. **Delete wins gives no partial record** in any design (20 of 20 scripts).
9. **Two failures exist in all designs, X01's included:** a delete that was not sent before "sign out and keep" is lost (a01 seeds 944 and 952), and the app's form today writes all its fields and so overwrites newer edits.
10. **The random generator alone is too weak.** 21 of 54 planted bugs were found only by hand-written scripts, and four were not found at all.

## The designs and the setup

| Name | What the phone remembers | Winner rule |
| --- | --- | --- |
| F1 | X01: queue of field values, one random id per edit | Arrival. `at` is stored, not used |
| F3 | A01 2.4: queue of field names, one random id per edit, `also` = ids of the older unsent edits it replaced. Values are read when sending | Arrival |
| **F3T** | F3, and each edit also sends `at` (when typed) and `base` (the cursor then) | Last typed, repaired |
| F2 | A02 section 5: triggers write changed field names with `at` and `base`, removal notes for deletes, one frozen batch | Last typed, repaired |

F3T is mine. I added it because F2 and F3 each have a gap that the other one closes.

- All designs use the same server: a counter per account under a row lock, field-level merge, deletion markers, a random epoch and a restore point.
- "Count net" means: the server sends the number of live records, and the phone downloads everything when its own number differs. A02 proposed it. I gave it to all designs so that the comparison is fair.
- F3 is a copy of A01's code. F2, C01 and C02 had no code to copy: I wrote them from the text, so a mistake there can be mine.

**The judge** knows what each student did and saw, not how a protocol works. It fails a run when devices differ at the end, an edit is lost without a word, a deleted item comes back, a value the student had replaced is the final one, an unsent edit leaves the screen, sync never ends, or a live record misses a required field.

**"Right" for the winner rule:** the value typed last in real time, on whichever device. Ending on another value is counted, not failed, because no student is told which one should win.

## Part A. What the phone remembers

### Hand-written scripts (OBSERVED, final code, count net on, 79 scripts)

| Design | Good | Ends on the older value | Deleted item is live | Breaks a rule |
| --- | --- | --- | --- | --- |
| F1, arrival | 62 | 7 | 3 | 7 |
| F3, arrival | 63 | 7 | 3 | 6 |
| **F3T** | **70** | 3 | 3 | **3** |
| F2, last typed | 69 | 3 | 3 | 4 |
| F1 with last typed | 65 | 3 | 3 | 8 |
| F2 with arrival | 52 | 8 | 3 | 16 |

The last two rows matter. **F2's memory only works with the time rule.** F1's memory gets worse with it, because F1 does not tell the server which edits a new edit replaced.

X01's own 11 scripts pass on F1, F3 and F2.

### Every script where the designs differ or fail

| Script | F1 | F3 | F3T | F2 |
| --- | --- | --- | --- | --- |
| copy 10, 11: a copied phone, and the server forgot its ids (90 days) | FAILS | FAILS | ok | ok |
| copy 14, 16: a copied phone, the old phone's clock was a day ahead | ok | ok | ok | FAILS |
| restore 11: accepted, not pulled yet, then a restore, then another phone replaces it | FAILS | FAILS | ok | ok |
| rollback 1: an edit made with an app bundle that has no sync | FAILS | FAILS | FAILS | ok |
| rollback 5: an unsent edit, then the same field edited in that bundle | FAILS | ok | ok | ok |
| a01 seeds 944, 952: a delete, then sign out with "keep", before sending | FAILS | FAILS | FAILS | FAILS |
| keep 2, clock 5, restore 9, a01 clone 3 | older | older | ok | ok |
| form 1, clock 6, "slow request here, later edit elsewhere" | older | older | older | older |
| rollback 3, accounts 2, restore 2 | item back | item back | item back | item back |

- "older" = all devices agree, but on the value typed first.
- "item back" = all devices agree, but an item the student deleted is live. In restore 2 the delete is newer than the backup, so the server never knew it.

### The scripts the coordinator asked for (OBSERVED)

| Script | F1 | F3 | F3T | F2 |
| --- | --- | --- | --- | --- |
| a01 clone 1: copy with an unsent edit | ok | ok | ok | ok |
| a01 clone 2: copy with an unsent new event, the original deletes it | ok | ok | ok | ok |
| a01 clone 3: ticked and unticked offline, the other phone ticked | older | older | ok | ok |
| A01 C02-2: restored phone with an unsent description | ok | ok | ok | ok |
| A01 C02-4: emoji on a new subject, killed during the merge | ok | ok | ok | ok |
| Form open during a sync, writes all fields (**the app today**) | older | older | older | older |
| Form open during a sync, writes only what changed (3 scripts) | ok | ok | ok | ok |
| Same backup restored twice (3 scripts) | ok | ok | ok | ok |
| a01 seed 944 | FAILS | FAILS | FAILS | FAILS |
| a01 seed 952 | FAILS | FAILS | FAILS | FAILS |
| a01 seed 953: a good title, then one that is too long | ok | ok | ok | ok |
| a01 seed 932, script 519 | not reproduced | not run | not run | not run |

- **Seed 953:** F1 keeps the good title on the server. F3, F3T and F2 keep the title from before both edits, because they only remember the name of the field. The judge accepts both. A length limit in the form removes the case.
- **Seed 932:** 530 scripts with this seed were clean on X01's code, in two profiles. A01's explanation (the old judge read the server twice at the same moment) stays INFERRED.
- **Seeds 944 and 952** are not F3's fault. F1 fails too. INFERRED: one last sync before sign out would remove most cases; offline, the app should say what will be lost.

### Random scripts (OBSERVED, final code, count net on)

| Design | Clean scripts | Seeds that failed |
| --- | --- | --- |
| F1, arrival | 6,100 | 1 (seed 73, now "restore 11") |
| F3, arrival | 6,700 | 1 (the same script) |
| F3T | 7,100 | 0 |
| F2 | 5,500 | 0 |

- F2 ran with every action. F1, F3 and F3T ran without "rollback", because rollback 1 is a known failure there.
- Three failures on the way were mistakes in my judge or simulator, not in a design. Each is fixed. The last one (F2, seeds 71 to 74) was a phone started from a backup whose tables were then emptied: it held the only copy of an edit.
- That case shows a real cost of F2 and F3: **if the app's tables are emptied while an edit is unsent, the text is gone.** F1 keeps its own copy.

### Without the count net (OBSERVED, 79 scripts)

F1 and F3 then break 10 scripts each. New failures: rollback 2, rollback 3 and wipe 1 in both, wipe 2 in F3 as well.

### C01 and C02 as first written (OBSERVED, earlier set of 52 scripts)

C02 passed 48 and failed copy 7, copy 8, wipe 1 and wipe 2. C01's comparing method passed 46. Its author has withdrawn it, so I stopped there.

### Lines of code (no blanks, no comments)

| Design | Client | Server | Total |
| --- | --- | --- | --- |
| F1, arrival | 228 | 130 | 358 |
| F3T | 259 | 144 | 403 |
| F2 | 250 | 149 | 399 |

Size does not decide. This is without HTTP, sign-in, screens and clean-up jobs.

## Part B. Who wins

### The rules

- **Arrival:** the last edit to reach the server wins.
- **Last typed, repaired (A02 5.1):** the server computes `typed = arrival time - (phone's clock when sending - phone's clock when typing)`. An edit loses only if the stored value is newer than the edit's `base` AND was typed later. A repair after a restore has no typing time and only fills what nobody wrote since.
- **Without `base` (A03 4.1):** the same, but only the time is compared.
- **HLC:** a hybrid logical clock per field.

### How often the final value is not the last typed one (OBSERVED)

Share of the fields that at least two devices wrote. **All rules converged in every history.**

| Situation | Arrival | Last typed, repaired | Without `base` | HLC |
| --- | --- | --- | --- | --- |
| Steady clocks | 21.8% | **0** of 8,524 | 0 | 0 |
| Clocks wrong by minutes, steady | 21.5% | 0 | 0 | 3.0% |
| Clocks wrong by days, steady | 21.5% | 0 | 0 | 13.9% |
| Clock changed by minutes while offline | 19.1% | 0.2% | 0 | 3.0% |
| Clock changed by days while offline | 19.1% | 1.9 to 2.3% | 1.6 to 3.5% | 12.6 to 15.9% |
| Mobile network (0.1 to 3 s) | 18.5% | 0 to 0.4% | not run | not run |
| Very slow network (1 to 30 s), 60% of edits seconds apart | 18.6% | 8 to 13% | 12 to 17% | 0 |
| Typing again while the first edit is being sent | 13 to 17% | 1.4 to 1.5% | 13 to 14% | 2.9% |
| Server restore | 17 to 22% | 0 | 0, but a replaced value came back in 1 of 60 histories | 4.8% |

**Do not read 20% as a real-life rate.** My histories keep devices offline for up to three weeks and make them meet on the same fields. The order of the rules is the result, not the size of the numbers.

### Claims from other documents

| Claim | Verdict |
| --- | --- |
| A02: 0 wrong in 16,000 histories with steady clocks | **Supported.** 0 of 8,524 fields in 2,800 histories. My sample is smaller |
| A04 attack 9: network transit time can turn two edits around | **Confirmed.** 8 to 13% in a profile made to provoke it, 2 of 1,001 fields on a normal mobile network |
| A03 4.1: `base` is not needed | **Refuted.** When typing while sending, a value the student had already replaced came back in 19 to 25 of about 60 histories. With `base`: 0 |
| C03's rule as written | Same numbers as the repaired rule on F1 and F3. But it treats "same device" as "seen", and copy 10 breaks that when the copy kept the device's id. Use the repaired rule |

I found two holes in A02's rule as written, both after a server restore: two repairs with time 0 let the older copy win, and a repair of a whole record lost its typing time. Both are fixed in my code.

### Can the server switch later? (OBSERVED)

Yes. I started with arrival, stored `at` and `base`, and changed the rule on the server halfway.

| Clocks | Histories | Fields | Not last typed | Of those, typed after the switch |
| --- | --- | --- | --- | --- |
| Steady | 600 | 1,790 | 2 | 0 |
| Changed by days | 600 | 1,797 | 34 | 22 |

So the first version must send `at`, `base` and the clock when sending. The rule itself can wait.

### A clock that never jumps

Measuring age with a clock that does not follow the wall clock gave 0 wrong of about 400 when clocks were changed by days. Alone it is bad after a reboot (6.3%). With the wall clock as a fallback it had no miss in either case. NOT CHECKED: whether Expo offers such a clock and a boot id. This is an improvement for later, not a condition.

## Part C. Delete against edit

Settled as "delete wins, and the device whose text was thrown away offers it back". I only checked it.

- 20 of 20 scripts pass on F1, F3, F3T and F2. No partial record, no live task under a deleted event (OBSERVED).
- F1 and F3 first lost the text without offering it when the server answered "gone". Fixed in both. **The rule needs its own test in the real app.**
- A delete must leave a marker even when the server never saw the item. Otherwise a copied phone brings the item back.
- **Still lost without a word:** a text the server had already accepted before the delete arrived. Nobody holds it as unsent, so nobody offers it.

## Smallest failing scripts

| What | Script |
| --- | --- |
| Arrival after a restore (F1, F3) | Backup of the server. Laptop edits a title, the server takes it, the laptop has not pulled yet. Phone pulls it. Server restore. Phone types a newer title and syncs. Laptop syncs: its old title wins |
| Copied phone, ids forgotten (F1, F3) | Phone edits, the answer is lost, backup. Phone syncs, edits again, syncs. 90 days pass. The copy syncs: the first value wins |
| Copied phone, wrong clock (F2) | Phone's clock is a day ahead. Edit, backup, sync, edit, sync. The copy has the right clock and syncs: the first value wins |
| Bundle without sync (F1, F3, F3T) | The old bundle opens the file, the student edits, the new bundle opens it. The edit is never sent, and the devices differ |
| Old bundle over an unsent edit (F1) | Edit, old bundle, edit the same field, new bundle: F1 sends the value it had stored |
| Sign out (all) | Edit, delete, sign out with "keep", before any sync. The delete is never sent |
| Form (all) | Open the form. A new title arrives from the laptop. Save the form after changing the note: the old title is back everywhere |
| Slow network (all) | The phone's request takes 5 minutes. A later edit elsewhere arrives first. The phone's older value wins |

## Planted bugs: is the test strong enough?

I planted 54 bugs over F1, F2, F3 and F3T, counting the same idea once per design (OBSERVED).

| Result | Bugs |
| --- | --- |
| Found by random scripts (all but one also by hand-written ones) | 29 |
| **Found only by hand-written scripts** | 21 |
| Not found | 4 |

- **The random generator is too weak for:** the repair after a restore, deleting an accepted row too early, a new id for an unsent creation, tasks left under a deleted event, a form that sends unchanged fields, forgetting the replaced ids (F3), a value that cannot be read sent as null, a new record that keeps its first typing time (F2), and `base` not limited to the restore point.
- **Found only by random scripts:** F2's triggers staying on while server data is written.
- **Not found, F3:** "a delete forgets the ids it replaced" and "a delete of an unknown record leaves no marker". Each one covers for the other. So `also` on deletes is not needed once a delete always leaves a marker.
- **Not found, F2 and F3T:** "two repairs with time 0". In the trace the older value does win, but the judge excuses it, because the other phone had not seen the newer value.

**Consequence:** port the hand-written scripts with the protocol. Random scripts alone would let 25 of the 54 through.

## Recommendations

### 1. Phone's memory: F3, with `at` and `base` (F3T). Confidence 80%

Ids protect against copied phones even when a clock was wrong, and times protect once the ids are forgotten: F3T has both, while F1 and F3 have only the ids and F2 has only the times. In 79 scripts F3T broke 3 and F2 broke 4, and the only one of those 3 that F2 passes (rollback 1) can be prevented with one line of build configuration.

**Which one I would build:** F3T, 403 lines, against 399 for F2 and 358 for F1.

What to build with it:

1. The count net. It costs a few lines and repairs emptied tables.
2. The line in `mobile/fingerprint.config.js` from V01 section 6, so that a bundle without sync cannot reach a phone that syncs. That prevents rollback 1.
3. Forms that write only the fields the student changed. **Without this, any protocol loses edits.**
4. A last sync before "sign out and keep", and a clear message when it is not possible.
5. An unconditional deletion marker on the server.

**What would change my mind:**

- The fingerprint line cannot be guaranteed. Then capture must happen in triggers: take F2, or write F3's rows from triggers (X05 shows triggers work in the real app; F3 with triggers is NOT CHECKED).
- Copied phones turn out not to exist in practice, for example because the OS backup leaves the database out. Then F2 is as good, with one request type instead of two.

### 2. Winner rule: last typed, repaired. Confidence 85%

It ended on the last typed value in every history with steady clocks and a normal network, and stayed within about 2% when clocks were changed by days, where arrival missed about 20%. It is also what protects F3 after a server restore and after 90 days, so it is a safety rule and not only a nicer result.

**What would change my mind:** edits seconds apart on two devices being common, or evidence that students expect the last device to sync to win. The server can then go back to arrival without a new app, but restore 11, copy 10 and copy 11 fail again.

### 3. Delete against edit: delete wins, text offered back. Confidence 90%

No partial records in any design. I would change my mind only if students often delete by mistake on one device while they write on another.

## Not covered

- **F3 with capture by triggers:** not built. This is the largest gap in recommendation 1.
- **Real phones:** everything ran in Node with SQLite files. X05 covers the real app, but not F3T.
- **Random scripts with "rollback"** on F1, F3 and F3T, because of the known failure.
- **Seed 932** was only tried on X01's code. The planted bugs were run with random scripts once, before the last fixes; on the final code I re-ran them with the hand-written scripts only.
- **The judge is lenient after a restore.** Some "older value wins" cases there are excused, so the restore numbers are a lower bound.
- **My own container ran without fsync,** to be fast. No test covers a Postgres crash.
- **How often these cases happen in real life.** No number here says that.
- **Typecheck:** the spike's TypeScript was not type-checked. Node runs it by removing the types.
- Load, cost, HTTP and sign-in: see X01, R04 and X04.
