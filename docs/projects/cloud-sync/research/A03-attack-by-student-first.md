# A03. Attack on C01 and C02, from what the student sees

Date: 2026-12-23. Author of C03, attacking C01 (smallest) and C02 (textbook), and C03 where it deserves it.
Code paths refer to `origin/main` at `02f4ed27`. Section numbers `2.x` are the student moments of C03 section 2.

Labels: **OBSERVED** (I ran it, or read it in the code or the design), **INFER**, **NOT CHECKED**.
Small runs are in `/tmp/cloud-sync-spikes/a03/run.mjs` (S1 to S6, in memory, C01's `plan`/`apply` and C02's printed trigger). X06 owns the disputed rules in X01's simulator: I ran none of those.

---

## 1. Verdict in 10 lines

1. **I give up two of my own rules.** "Last typed wins" and "a later edit revives" do not earn their cost for the first release. Arrival order and final deletes are right. Details in 4.1 and 4.2.
2. What replaces them is one principle: **record now, decide later.** Send the typing time, keep deleted content 30 days, keep the copy made before joining. Each is a few lines, and each lets the server change its mind without a new app.
3. The protocols of C01 and C02 both survive my angle. In normal use a student cannot tell them apart. The harm I found is in forms, sentences, first sign-in and silence.
4. **Worst finding, in all three designs:** an edit form left open puts an old value back, with everybody online. C01 calls this "impossible". It is not (S1, S2).
5. **C01 must change:** the unticked box on the student's own laptop deletes unsent work in silence, right after saying it is saved.
6. **C02 must change:** a stopped sync is announced only in Settings. A new phone set up from a backup starts in that state.
7. **Both must change:** no question when the account is empty, so a sister's timetable or a wrong Apple account is uploaded at once. And a question with false words in the most ordinary case, the same timetable on both sides.
8. **Both forgot the door:** on a new phone the app opens the school picker, and nothing there says "I already have an account".
9. **C03 must change:** same timetable does not mean same person. A classmate's phone breaks my "no question" rule.
10. For the final design: C01's visible messages, C02's memory mode and account clean-up, C03's sheet with the account name, reduced to one sheet with one rule (section 5).

---

## 2. Attacks that succeeded

### 2.1 The list, worst first

**A1. An open form changes a value back. C01, C02, and partly C03. OBSERVED (S1, S2).**

1. Phone: open "Dentiste, 10h" for editing. Lock the phone.
2. Laptop: move it to 14h. Sent at once.
3. Phone: unlock. The app returns to the front and syncs. Its database now says 14h. The form still holds 10h.
4. Phone: change the title, save.
5. Result: 10h goes back up as if the student had typed it. The laptop shows 10h. Nobody was offline.

- Why: the editor reads the event once (`personal-events/form/hooks.ts`, `useEventToEdit`) and saves every field (`form/build.ts:16-33`, `data/repository.ts:53-87`).
- C01 asks for the right thing, "the edit form must write only the fields the student touched", then says it "falls out of the design for free" because "a form that rewrites the same values sends nothing" (line 135). It also marks X01's bug 4 "Impossible: equal values are not a change" (line 272). It is not free: the values are not equal any more: the sync moved the base while the form was open.
- C02 says nothing about forms. Its trigger, as printed, queues `time` in the same sequence.
- C03 has the rule "send only changed fields", but only for the personal event form.
- **Harm:** a missed appointment. It is the one "it changed back" case that needs no bad network.
- **Smallest fix:** one helper, `changedFields(opened, values)`, used by every form on both platforms, and one test per form. S1b shows it repairs the case. About 15 lines plus tests.

**A2. The subject editor has the opposite bug: a sync wipes what is being typed. All three designs. OBSERVED in code, the last step is INFER.**

1. Phone: open the subject "Algèbre", type five lines of notes. Switch to the camera to check the board.
2. Laptop: change the colour of "Algèbre".
3. Phone: come back. The sync writes the new colour.
4. The editor is keyed by the row's `updatedAt` (`subject-editor-screen.tsx:19-20, 51`), so it restarts with the stored values. Five lines are gone, and the "discard changes?" guard never ran.

- If the sync leaves `updatedAt` alone, the editor does not restart, but Save writes title, colour, emoji and note together (`subject-editor.tsx:326-340`) and undoes the laptop's colour. One of the two happens in every design.
- **Smallest fix:** never restart a form that has unsaved changes, plus the helper of A1.

**A3. C01: own laptop, box not ticked, work deleted in silence. OBSERVED in the text (lines 125 and 603).**

1. Own laptop. "Rester connecté sur cet ordinateur" is unticked, because that is the default and the student did not read it.
2. In the train, no network. Three tasks added. The page says "Enregistré dans ce navigateur, pas encore envoyé".
3. The student closes the browser. The session cookie ends with it.
4. At home, opens TimeCalendar: no session, so "the next opening without a session deletes the account database".
5. Three tasks are gone. The sentence on the screen had promised the opposite.

- C02 and C03 lose the same three tasks, but the browser asks before closing, and nothing claims they were saved.
- **Smallest fix:** C02's memory mode with the "leave page?" warning. In that mode the sentence is "Pas encore envoyé. Gardez cette page ouverte."

**A4. C02: sync stopped, and nobody says so. OBSERVED in the text (lines 68, 72, 148 to 150, 895).**

1. September: a new iPhone set up from the old one. All calendars and tasks are there, so the student sees nothing to do.
2. The token does not travel with a backup, so the phone is `paused`. Only the Settings row says "Reconnexion requise".
3. 20 October: homework added on the laptop.
4. 22 October: the student looks at the phone. No homework. No message.

- The dot C02 proposes appears after 7 days **with unsent changes**. A phone used only for reading has none, so it never appears.
- Same end if a password reset or "sign out everywhere" ends the phone's session.
- C01 shows one line on Home (line 215). C03 too. Both need the owner's yes.
- **Smallest fix:** C01's line, for signed-in students only, whether or not something waits.

**A5. First sign-in with an empty account: no question, wrong data uploaded. C01 (57, 144) and C02 (59). OBSERVED in the text.**

*Sister's tablet.* Théo signs in for the first time in his life, on the family tablet. The account is empty, so nothing is asked. His sister's calendar, events and tasks go to our server and later to his phone. He deletes "that strange calendar" on his phone: it leaves her tablet too. Neither design offers an undo here: C01 has none (165), C02 saves its copy "before either answer" and no question was asked.

*Wrong account.* Léa used Google in September. In January she taps Apple on her laptop, with a hidden address. New empty account. C01: "Vos données suivent maintenant votre compte." C02: "Vos données sont enregistrées dans votre compte." Both sentences confirm her mistake. She now has two accounts that never meet. C01 shows "Compte créé" (622), after the upload.

- **Smallest fix:** show the method, the address and what will be sent, before sending. Section 5, rule 1.

**A6. New phone without a backup: the student is led to import again, then meets a question nobody can answer. C01 and C02. OBSERVED in code and text.**

1. Old phone lost. New phone, app installed. The first launch pushes the school picker (`onboarding/store/first-launch.ts`).
2. Neither C01 nor C02 mentions a way to sign in from there. The student imports L2 Info again, as today.
3. Days later they find the row in Settings and sign in. Now both sides hold data, so both designs ask.
4. C01: "Ce téléphone et votre compte contiennent des **données différentes**. Sur ce téléphone : L2 Info. Dans votre compte : L2 Info, 14 événements." The names are the same. What is different?

- If the student had typed three events meanwhile and taps [Utiliser seulement celles du compte], C01 removes them with no copy (after a second confirmation).
- **Smallest fix:** a plain text link on the first screen, "J'ai déjà un compte TimeCalendar". It proposes nothing to anybody new. The owner should confirm it. Plus rule 1 of section 5.

**A7. C03, my own rule: a classmate's phone. OBSERVED in my text (2.3, case B).**

1. Léa's phone is empty of battery. She signs in on Tom's phone to check a note. Tom is in the same group, so the same school feed.
2. C03: same timetable, "same student", no question.
3. Tom's appointments and notes go into Léa's account and onto her laptop. My 30-day copy repairs Tom's phone, but by my own text "it never touches the account".

- C01 and C02 ask here, with counts. They are better.
- **Smallest fix:** decide on what is typed, not only on the feed. Section 5, rule 1.

**A8. The undo of a first merge throws away later work. C02 and C03. OBSERVED (S6).**

1. Théo joins his sister's tablet with "Tout réunir". She keeps using it and adds "Brevet blanc" on day 6.
2. Day 10: he taps "Annuler cette connexion". The old copy is put back. "Brevet blanc" leaves the tablet and stays in **his** account.

- **Smallest fix:** the button says what it removes: "2 changements faits ici depuis le 12 mars seront retirés", and lists them.

**A9. The brake against mass deletes. C02 and C03. OBSERVED (S5, rule only).**

1. A project event holds 21 checklist items out of 40 tasks. The student deletes the event. The app deletes its tasks in the same step (`personal-events/data/repository.ts:95-111`), so 22 delete rows are queued.
2. C02: `hold`. Nothing is sent or received any more. The question is only in the account screen. This is A4 again, caused by one tap.
3. C03: worse in one way. The deletes are dropped, so the event and 21 tasks come back.

- **Smallest fix:** count only deletes the student did not start from a screen, or do as C01: an emptied table refills itself, so no brake is needed.

**A10. Deleted on Monday, improved on Wednesday, gone on Friday. C01 and C02. OBSERVED (S4).**

1. Phone, offline, Monday: delete "Oral". Laptop, online, Wednesday: add "Sujet 4, salle B12" to it. Accepted.
2. Friday: the phone finds the network. The event vanishes from the laptop.

- C01 has a line with [Restaurer], but only for an edit that **lost**. This one had been accepted, so no line. C02 is silent by design (88 to 90).
- C03 keeps the event. Rare: one record, two devices, days offline. See 4.2 for the cheap answer.

**A11. C01: the Restore line may return an event without its tasks, or twice. INFER.** The line stores "typed text that lost" (`lost`). The tasks were deleted with the event, and nothing says they are stored. If two devices both lost text, both offer [Restaurer], each with a new id: two "Dentiste". C01 says the line was not modelled (772). Fix: store the event whole, with its tasks.

**A12. C01: the same appointment twice.** Web parity ships before accounts, so students type "Dentiste, mardi 10h" on the phone and on the web. After "Tout réunir": two events. C01 accepts it (163, 609). C02 and C03 merge the same title, start and end. That is about 10 lines and it is the ordinary case, not a rare one.

**A13. C01: marking an exam makes the class disappear. OBSERVED (S3), very rare.** One record per event id holds `hidden` and `exam` with one snapshot (230). The student hid class A once. The school reuses the id for class B, with another title and another date. The student marks B as an exam: the snapshot becomes B, `hidden` stays, B vanishes. X02 saw both title and date change in 10 of 7,718 ADE cases. When the title stays the same, two separate records do not help either (S3): X02's own rule 4 hides it. Fix: when the snapshot moves to another class, clear the other mark. One line.

**A14. Typed, then locked at once. C01 and C03.** Save, lock the phone within 2 seconds, open the laptop: nothing there until the phone is opened again. C02 also sends once when leaving the app. Take that. (How long iOS lets the request finish: NOT CHECKED.)

**A15. C02's 5 minutes.** Phone synced at 14:00. Task typed on the laptop at 14:01. Phone opened at 14:02: "at most every 5 minutes", so nothing is asked before 14:05. This is the moment that decides whether the student believes in sync. C01 asks at every return. Take C01's.

### 2.2 Sentences that promise what the rules do not keep

| Design | Sentence | When it is false |
| --- | --- | --- |
| C01 | "Enregistré dans ce navigateur, pas encore envoyé" | Box unticked: deleted at the next opening (A3) |
| C01 | "contiennent des données différentes" | Same timetable on both sides (A6) |
| C01, C02 | "Il disparaîtra de tous vos appareils" | Not from a paused phone, until it reconnects |
| C02 | "Vos données sont enregistrées dans votre compte" | One note is too long, or it is the wrong account (A5) |
| C02 | Value "Désactivé" on a row never used | True, but reads as something to repair. A small push |
| C03 | "Il ne reste rien de TimeCalendar dans ce navigateur" | The browser held a guest timetable before |
| C03 | "Vos prochaines modifications ne seront plus envoyées" (sign-out, keep) | They are sent when the same student returns |
| C03 | "À jour" | A text is too long and was never sent |

### 2.3 Moment by moment

"Worse", "equal" and "better" compare with C03.

| Moment, exact sequence | C01 shows | C02 shows |
| --- | --- | --- |
| **2.1** Opens Settings, never signs in | Row, no badge. **Equal** | Row with "Désactivé". **Slightly worse** |
| **2.2** Taps the row, wants Google | Three buttons. **Equal** | "Se connecter", then a second page with three choices. **Slightly worse**, one more page |
| **2.2** iPhone, email: password chosen in Safari, back to the app | Takes X04 section 5, so the page recovers. **Equal** | Not described. X04 saw a page that says the attempt expired, after a success. **Worse** |
| **2.2** Came with Google, types a password later | "Wrong password", no hint. **Worse** | Same. **Worse** |
| **2.3** First account, phone full, right account | One sentence, no question. **Better by one tap** | Same. **Better by one tap** |
| **2.3** First account, wrong account or someone's tablet | Uploaded at once (A5). **Worse** | Same. **Worse** |
| **2.3** Second device, empty | Calendars, then classes, then tasks, counters last. **Equal** | Same, plus "2 calendriers et 14 événements récupérés". **Equal** |
| **2.3** Second device, same timetable, own data | A question with false words (A6). **Worse** | The same question with better words and real names. **Slightly worse** |
| **2.3** Same timetable, classmate's phone | Asks. **Better** (A7) | Asks. **Better** |
| **2.4** Types on the laptop, opens the phone one minute later | There. **Equal** | Maybe not (A15). **Worse** |
| **2.4** Saves on the phone, locks it at once, opens the laptop | Not there. **Equal** | There, INFER. **Better** (A14) |
| **2.5** Phone types "Exposé" offline on Monday, laptop types "Exposé reporté" on Wednesday, phone online on Friday | "Exposé" everywhere, silent. **Worse**, rare | Same. **Worse**, rare |
| **2.5** Ticks offline by mistake, unticks, tablet had ticked | Stays ticked (679). **Worse**, tiny | Unticked. **Equal** |
| **2.5** Form open while the other device edits | Changes back (A1). **Worse** | Same. **Worse** |
| **2.6** Tablet deletes, phone then edits the text offline | Gone, one line with [Restaurer]. **Better:** it explains, and deleted means deleted | Gone, silent. **Worse** |
| **2.6** Same, but the edit was accepted first (A10) | Gone, no line. **Worse** | Gone, silent. **Worse** |
| **2.7** Removes TD2, 3 tasks attached | "3 tâches n'auront plus de cours", no "hide instead". **Equal** | No word about the tasks. **Worse** |
| **2.7** Renames a calendar in the metro | Error, try again later, as today. **Worse** | Works. **Equal** |
| **2.8** Session ended, reads only | Home line. **Equal** | Settings row only (A4). **Worse** |
| **2.8** App too old, or service off for weeks | Account screen only. **Equal**, all three are weak here | Row only. **Equal** |
| **2.9** Library, closes the browser, forgets to sign out | Data stays on the disk until somebody opens TimeCalendar there. No time limit in the text. **Worse** | Memory only, 12 hours. **Equal** |
| **2.9** Library browser that restores its last session, next person within the hour | Signed in as the student. **Equal** | Same. **Equal**: the 12 hours only limit it |
| **2.9** Signs out with Google | Says Google stays signed in. **Equal** | Says nothing. **Worse** |
| **2.10** Théo joins the tablet by mistake, second device | Asked with names, no undo, events deleted one by one. **Worse** | Asked with names, undo that also cleans his account. **Better** than my undo |
| **2.11** New phone from a backup | Home line. **Equal** | Silent (A4). **Worse** |
| **2.11** New phone, no backup | No entry on the first screen (A6). **Worse** | Same. **Worse** |
| **2.11** Phone stolen: laptop, "sign out everywhere" | Works. The thief keeps what is on the phone, and the text does not say so. **Slightly worse** | Same. **Slightly worse** |
| **2.12** Forgets the password while signing in on the laptop, resets it | Box ticked by default (629): the phone in the pocket is paused, Home says so. **Slightly worse** | Default not stated. If ticked, silent (A4). **Worse** |
| **2.12** Signs out with "keep", returns, same account | No question, edits sent, deletes come back. **Equal** | Same. **Equal** |
| **2.12** Signs out, other account signs in | Ordinary dialog. **Slightly worse** | "Ces données viennent d'un autre compte". **Equal** |
| **2.13** Deletes the account | Phone keeps its data. **Equal** | Asks keep or remove. **Equal** |
| **2.14** Hides a class on the web, the room changes | The phone still rings, "later" (291). **Worse** | Still rings, accepted (863). **Worse** |
| **2.14** Web, "what is due this week?" | No list. **Worse** | No list. **Worse** |

About the 2.9 row: MDN says some browsers restore sessions, and that this "can cause session cookies to last indefinitely" ([Using HTTP cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies), page modified 2026-11-17, read 2026-12-23). So "until the browser closes" is not a limit. The server must hold the 12 hours.

---

## 3. Attacks that failed

- **C01's "335 days ago" silences another holder's alerts.** Today production refreshes nothing on its own (V01 section 2, empty cron), and in the phone app only a developer screen adds a calendar by token (`dev-import-screen.tsx:7`). I found no way for two students to share a row. It becomes real if the cron is switched on **and** tokens are shared.
- **C01: a friend renames my calendar.** Same reason: no friend holds my token.
- **C02: exam hidden by its own mark.** The start is in the key, so a reused id makes a new record.
- **Cleared notes that come back at first sign-in.** Both separate "never set" from "emptied". Holds.
- **Keep, then return, then a stale position (X-5).** C01 has no position, C02 downloads everything. Holds.
- **The same calendar twice after joining.** Both merge on the server. Holds.
- **C01, tables emptied by accident.** They refill, nothing is deleted. The best of the three.
- **A hotel page or a 503 shows "reconnect".** Both accept only `invalid_grant`. Holds.
- **Task text replaced under the cursor.** Every keystroke is stored, so the field counts as unsent (`event-checklist.tsx:405-440`). Holds.
- **Deletes recorded while signed out empty another account.** Both drop them. Holds.
- **Rollback to a bundle without sync.** V01 section 6 proves the runtime can be cut with one line. Not a reason to prefer any capture method.

---

## 4. The disputes

| # | My answer | Strongest case for the other side | Sure |
| --- | --- | --- | --- |
| D1 | **Arrival order now. I withdraw C03 3.1.** Send the typing time from day one, store nothing, count | An old text replacing a new one, days later, is the story people tell about broken sync | 80% |
| D2 | **Delete wins. I withdraw revival.** Take C01's line, with the tasks. Keep content 30 days | A10: an accepted note vanishes, and in S03 six of eight invented students expected it to survive | 75% |
| D3 | **Split:** local queue on a ticked computer, memory elsewhere | One path is less code, and with online only "saved" always means saved | 90% |
| D4 | **Neither my rule nor theirs.** One sheet whenever joining would add something new to the account (section 5, rule 1) | "Never ask" is one screen less, and most people joining are alone with their own data | 70% |
| D5 | **Triggers that write a name and a time, nothing else** | C01's comparison needs no capture and heals emptied tables. Repositories plus a test are also sound | 60% |
| D6 | **One generic table.** All three designs agree, and the student sees nothing of it | Typed columns let Postgres refuse our own bugs | 90% |
| D7 | See 4.3 | Every item shipped early helps people who never sign in | 70% |
| D8 | See 4.4 | | 75% |

### 4.1 D1: is "last typed wins" worth its cost?

**No, not now.** Honest account:

- *Is the rule sound?* Mostly. X01's failure (a phone one minute late loses its own newer edit) is a raw clock. My rule uses elapsed time, so a constant error does no harm. It still fails if the clock is changed between typing and sending: 1.8% of my stress histories, where arrival order cannot be fooled.
- *What does it buy?* Only one case: same field, two devices, and the text typed first arrives last. Edits leave after 2 seconds or at the next opening, so one device must have stayed offline and closed for the whole time between the two.
- *What does it cost?* About 40 server lines, a stamp per field for life, a special case after a restore, and a rule I cannot point to in a named product. The owner asked for established practice. Todoist and Figma use arrival order (R01 4.2).
- *Hybrid logical clocks?* They fix the case X01 found, because a device never goes behind what it has seen. They do not fix the Monday and Friday case better than I do: for two edits that never saw each other they compare device clocks, and a phone one day ahead wins for a day. With one server they add nothing over arrival order plus a typing time. INFER.

**The cheapest version that keeps the door open:**

1. Each change carries `at` and each request `sentAt`, both read on the device. In C02 the trigger fills one more column. In C01 there is no moment of typing, so the row's own time has to serve. Three tables already have one: `exportedAt`, renewed at each save (`form/build.ts:32`), and `updatedAt` on tasks and subjects. Calendars and marks need one.
2. The server stores nothing new. It counts one thing: *a value was replaced by one typed more than an hour before the stored one arrived.* `updated_at` on the record is enough, as an upper bound.
3. If the count stays near zero, the question is closed. If not, the server starts to compare. No new app is needed.

**`base` per edit is not needed.** If no clock jumps, a value typed before another one arrived cannot have seen it. `base` only protects against clocks changed by hand. So "send `at` and `base` from day one" is right about `at` and pays too much for `base`.

Two corrections to C01. Line 89 says the time can be added later "without a new client format". True for the server, but apps already installed would never send it. And section 12 waits for testers who "report a value that went back": the design never tells them, so only a counter can.

### 4.2 D2: is revival worth its cost?

**No.** It saves an edit, but the student sees a deleted thing return with no reason given. S02 calls that a serious breach of trust. C01's line does better: the event stays deleted, the student is told, and one tap brings it back.

The case the line misses is A10. **Cheapest open door:** a delete that has not seen the latest change is refused, and the event stays. This is ordinary conditional deletion: Google Calendar's guide describes updating or deleting "only if it has not changed since you last retrieved it", with `If-Match` and 412 ([guide](https://developers.google.com/workspace/calendar/api/guides/version-resources), read 2026-12-23). Both designs already send what the device had seen when it froze the batch, and both clients already accept a record that comes back (INFER). So this can be a server-only change later. Not now, because event and tasks must be judged together, or the event survives without its tasks: 15 to 25 lines and new tests.

### 4.3 D7: before accounts

| Must ship first | Reason |
| --- | --- |
| Delayed calendar delete, before #706 | The only item with a deadline |
| **Forms save only what changed and never restart over typing** (A1, A2) | In no list today. Must be in the installed app before the first synced record |
| Text limits in forms | Otherwise "too long" appears after sign-in |
| Refresh on return to the app | Helps everybody |
| Marks as rows, snapshot, resolver, "Tâches sans cours" | Moves real data. Goes alone |
| "Synchroniser" becomes "Actualiser" | One word, one meaning |
| Web: safe store, hide, personal events, checklists, orphans | Owner's request |

Scope creep, mine included: **my web task sheet** (300 to 400 lines) and **my alert filter for hidden classes** (200 lines, and the server learns what an anonymous phone hides). Both can wait. For the second, one sentence on the hide screen: "Les alertes de changement restent actives pour ce cours." Also C01's "status per calendar".

### 4.4 D8: what the owner would call too much

| Item | Design | Verdict |
| --- | --- | --- |
| Stamps, revival, the split into three sheet variants | C03 | Remove |
| The brake | C02, C03 | Remove, or never let one gesture trigger it |
| `soft`, `restores` list, `forgotten`, weekly full download | C02 | All of it serves a restored database or a restored phone. The student never sees the difference in normal use. Ask A01 or X06 whether one restore point is enough |
| Undo button for the first merge | C02, C03 | Keep the **copy** from day one (one row). Build the button when the first student needs it |
| Restore line | C01 | Keep. It replaces revival and silence |

---

## 5. What I would take into one final design

1. **One sheet, one rule (new, replaces C03 2.3 and C01/C02 3.5).** It appears when joining would add something the account does not have: a calendar, or anything typed. Otherwise nothing is asked. The server compares the feeds, which it must do anyway to merge them.

   > **Ajouter les données de ce téléphone à votre compte ?**
   > Vous êtes connecté avec Apple : lea.m@exemple.fr
   > Sur ce téléphone : L2 Info, 4 événements, 7 tâches
   > Dans votre compte : L2 Info, 14 événements, 22 tâches
   > [Ajouter] [Ne pas ajouter] [Annuler]

   With an empty account, the fourth line reads "Votre compte est vide. Vous en aviez déjà un ? Vous avez peut-être utilisé une autre méthode." With another account's data, the title says so. "Ne pas ajouter" keeps a copy for 30 days. A student can answer it, because it asks "is this yours?", not "which of these do you prefer?". It covers the sister, the classmate, the wrong account and the second device with the same words.
2. **From C01:** the Home line when sync is paused. The Restore line, with tasks. The task count before removing a calendar. Sync at **every** return to the front. Tables that refill themselves. "Google reste connecté sur cet ordinateur".
3. **From C02:** memory mode with the leave warning, and 12 hours held by the server. One send when leaving the app. The clean-up of the account when a merge is undone. Calendar name on the subscription, so it can be changed offline. Same title, start and end means one event. "Ces données viennent d'un autre compte".
4. **From C03:** "J'ai déjà un compte TimeCalendar" on the first screen. The email path page by page. The sentence "Déjà venu avec Google ou Apple ?" on every failed password. [Masquer plutôt] beside delete. The reset box unticked, with words that name a stolen phone.
5. **New:** `changedFields` in every form. `at` and `sentAt` in every request, and one counter.
6. **Removed from C03:** stamps, revival, the brake, the web task sheet, the alert filter. About 600 to 700 of the 1,000 lines my stance had added.

**C01's protocol or C02's?** From the student's side the only daily difference is "changed and changed back", which is tiny. Let proof decide, not taste. If C02's queue is chosen, the typing time comes for free.

---

## 6. What I did not check

- No phone, no browser and no real server. A1 and A9 use the rules as written, on SQLite and in memory. A2 is read in the code: whether a sync renews `updatedAt` depends on code nobody has written.
- How often a form is open during a sync, or two people share a device. No design has numbers. S01 to S03 are invented students.
- Whether iOS lets the last request finish after the screen locks (A14).
- Whether C02's client really shows an event again after the server refuses its delete (4.2). Reasoned from sections 5.4 and 5.5 only.
- My claim that `base` is redundant is reasoning, not a run. X06 can test it cheaply: arrival order, `at` only, `at` plus `base`, with clock jumps.
- C04 was not attacked: it is outside my task, and its own verdict is that the engine loses.
- The French sentences in section 5 have not been read by a student.
