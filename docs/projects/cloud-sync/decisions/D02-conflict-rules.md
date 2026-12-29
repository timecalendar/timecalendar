---
kind: decision
id: D02
status: approved
traces-to: [P01, P02]
---

# D02: The change made last wins, field by field, and a deletion wins over a change

## Context and evidence

Two devices of one student can change the same thing while one of them is offline. No screen may ask the student
to choose between versions ([product.md](../product.md), stop conditions). The rule must therefore be one that a
student would find normal, and it must hold when requests are lost, when a phone is copied to a new one, and when
the server is restored from a backup.

The candidates ran in one simulator, with one judge and a real Postgres ([X06](../research/X06-disputed-rules.md)).
A result is "wrong" when all devices agree on a value that was not the last one typed.

| Situation | Last to arrive wins | Last typed wins, as below |
| --- | --- | --- |
| Clocks steady, right or wrong | About 21% wrong | 0 of 8,524 fields |
| Clock changed by days while offline | About 19% | About 2% |
| Normal mobile network, two changes close in time | About 18% | 0 to 0.4% |
| Two changes seconds apart, on a very slow network | About 19% | 8 to 13% |
| After a restore of the server | An accepted change can be lost | Kept |

These histories were built to collide. The percentages compare the rules. They do not predict real life.

"Last to arrive" also failed three hand-written scripts that the rule below passes: an old value came back after a
restore, and twice from a copied phone.

## Choice

**The unit is one field of one item.** Two devices that change the title and the place of an event both keep
their change. The start and the end of an event are one field, `time`, so that an event never ends before it
starts.

**For one field, the change made last wins.** Each change carries three facts, from the first version that syncs:

- `id`: a random id, made when the student edits. The server applies it once.
- `at`: the time shown by the device when the student edited. The request adds `sentAt`, the time shown when it is
  sent. The server uses only the difference, the age of the change, so a clock that is wrong but steady has no
  effect.
- `seen`: the account counter up to which the device had read everything at that moment, or the version of its own last
  accepted change to that field, if that is higher. When an answer accepts a change, the rows still waiting on the same field take its
  version. When a change of the same field still waits on the device, `seen` is no higher than the one of that change:
  the screen kept what waits, so the student never saw what came since. This does not concern a calendar that is added
  again: no text of it is offered. A device that had seen a value, or had written it itself, always replaces it, whatever
  the clocks say.

**What counts as seen, for one field of one record.** The server takes the highest of `seen` and the versions really written on
that field by the edits this change replaces, and by the changes before it in the same request, new or repeated. An edit answered
`older`, a field that lost in a creation, and an id known only because another change replaced it wrote nothing: they do not
count. An edit never names a waiting creation among those it replaces: the creation comes first in the same request.
A deletion compares each text in the same way, so the student's own text never counts as unseen, while the server knows the id.

```ts
// typed: when the change was made, in server time. A repair has no time, so it only fills.
const typed = change.at === null ? 0 : Math.min(now, now - (request.sentAt - change.at))
const newerHere = stored !== undefined && stored.version > seenOfField(change)
if (newerHere && (change.at === null || stored.typed > typed)) return "older"
save({ value, typed: Math.max(typed, (stored?.typed ?? -1) + 1), version: ++account.version })
```

- **Unknown to the device and typed later:** the stored value stays. The answer says `older` and carries the
  current item, so the device shows it at once.
- **A repair** is what a device sends again by itself after a restore or a first sign-in. Nobody typed it, so it
  never replaces something written since.

**A deletion wins over a change,** whichever came first. There is one exception. A task that is deleted only because
its event was deleted stays, when the account already has a later move of it to another event or class. A deleted id
never comes back by a sync, and a deletion leaves a marker even for an item the server never knew. **The text it
throws away is offered back:**

| What happened | Who offers it back |
| --- | --- |
| A device sends a change to an item already deleted | That device, which holds the text |
| A device deletes an item whose text was changed elsewhere since it last looked, or an event to which a task was moved since, or an event that has a task its screen did not show | Every device that held the item. The deletion they download carries the last text of the account, for 30 days |
| A device moves a task to an event already deleted in the account | Every device that held the task. The deletion carries the whole task, with this move, for 30 days |

So the device where the text was typed offers it, whichever way it happened. One rare case remains. A new item waits on
a phone and on its copy, and one of the two changes it. The account takes the creation, which carries the new text, but
not yet the change itself, because the message was full. If the other one then deletes the item, or sends an older text
for the same field, only the device that made the change can still offer or send the new one. The older text can also be
the creation itself, sent again more than 180 days later, when the server has forgotten its id. If the device that made
the change is lost or erased first, the new text is lost, as in loss 4. After 30 days only the first row of the table
still works, because the account no longer holds the text. [Restaurer] creates a new item, with its tasks, under new ids
computed from the old ones. Two devices that both restore therefore write the same item. It only fills, like a repair,
so an edit made after the first restore stays. A device that receives the item closes its own line once every task it
offers exists there.

An item that is offered can live again, after a restore of the server or because it was deleted while signed out, and
then be deleted with another text. A restore can also take a text that a device still shows. Nothing says which text was
typed last, so the device offers each of them, in a line of its own with its own 30 days, and never the same text of one
item in two lines. The same is true when a deletion brings a text that this device had never received, while another
text of the same field, typed here, still waits. The device offers both: the text of the account in the line of the
item, as on the other devices, and the one typed here beside it. A text that this device had received before the new one
was typed is replaced, as by any edit, and gets no line. [Restaurer] on an earlier line creates an item of its own. Two
devices that restore the same earlier text write the same item. A text that was brought back and lost to another one is
offered again.

A phone or tablet that keeps its data keeps its offers for the rest of their 30 days: after signing out with "keep",
after the account was deleted, and when the same student joins an account again, whatever the answer on the sheet. When
somebody else joins, the offers end, whatever the answer. A text that should come along is restored before the sign-in: the
item is then one that the sheet counts. Nothing of an offer enters an account before [Restaurer].
Signing out with "remove", or putting back the copy set aside, ends the offers of that device, and the student is told
first ([D04](D04-joining-and-leaving.md)). A browser that removes its copy ends them too.

**An event is offered with all its tasks.** One unseen text, in the event or in any of its tasks, and the deletion carries them
all. A task deleted for itself is offered alone.

**Other rules**

- **Cleared is a value.** Emptying a note is a change like another. "Never set" is an absent field.
- **Deleting an event deletes its tasks.** A task added to it meanwhile on another device follows the table above.
  A task moved to it is deleted too, whether the move or the deletion comes first.
  The deletion of an event names the tasks that the screen showed on it. The server counts every other task that it has
  on that event as not seen, whatever `seen` says, and offers it back with the event.
- **Undo is a new change, except for a deletion that was never recorded for the account.** It restores only what the
  action changed, with the time of the undo.
  - Undoing a recorded deletion creates a new item. In the same account, it also receives what the device keeps for the
    deleted one without knowing it.
  - A deletion made after signing out with "keep" is not recorded. Until the next sign-in, its undo puts everything back
    as it was, with the edits that waited and their own time, and adds nothing to send.
  - After a sign-in, except by another person, the undo creates a new item if the deleted one is not there. If the
    account has sent it back, that one stays, and the deleted one comes back beside it, as a new item, only when it holds
    a text that the other does not show. A tick or a colour stays as the account has it. When no second item is made,
    what the phone kept for the deleted one without showing it is put back in the one that stays, in the same account, as
    a repair: only the fields that this one has never had. Another value stays as the account has it.
  - **While a device holds the account of another person than at the time of the action, its undo writes nothing**
    ([D04](D04-joining-and-leaving.md)). This is true for every undo, not only for a deletion. What was done without an
    account can still be undone after a sign-in. An undo works once: played again, it writes nothing. If it failed and
    saved nothing, it can be played again.
- **A repair replaces only what nobody changed since.** After a restore, it is allowed on fields that the backup
  brought back ([D11](D11-restore-pause-versions.md)).
- **"Reset all subjects"** resets the subjects known on the device at that moment.
- **Order of tasks:** each task has its own position, a short text that always leaves room between two others.
  Equal positions are ordered by id. When a run of them is too long or equal, the device spreads it, as a change
  without a time.

### What can be lost, exhaustively

1. The same field of the same item is changed on two devices before they sync: the earlier change is replaced
   without a message.
2. In that same case, the earlier one can stay instead, when a clock is changed between typing and sending, when a copy
   of the phone sends the change with another clock, or when the two changes are so close that the delay of the network
   is longer than the gap between them. For a new item or a calendar added again, the time of typing is that of its
   creation, because it is sent with that time and with what the screen shows by then. A change never gets an earlier
   time than the value it replaces, so it can also take over a wrong time from that value. Three rare cases do the same to
   a later change that had seen the earlier one, when one of the three reasons above is also there. (a) The account knew
   the earlier change: it had accepted it, or the later one had replaced it before it was sent. A device that never got
   that answer, the phone itself or a copy of it, sends the earlier change, or the later one that replaced it, more than
   180 days later, when the server has forgotten the id of the earlier one, also when the device had read its own first
   change back from the account while that change still waited. The same happens without the 180 days when the later change
   replaced more than 500 others, because the server reads only 500 ids. (b) An item was edited before
   the account had it: a new item, a calendar added again, or an item given back after a restore. The account received
   the creation with the edited value in one request, and the edit itself in a later one. Another device read the value
   from the creation, and changed it before it had received the edit itself. (c) A device added a calendar and never got the
   answer. The server then lost this calendar, and the student added it again on that device, which sends its creation
   once more, with the values and the time of the first one. When the clock of that device was set back meanwhile, by
   more than the time between this creation and a later change on another device, the name, the colour or the visibility
   of the creation replaces the later one.
3. After a restore of the server, two devices hold different values of one field. A device that holds the value of the
   backup, or one from before it, sends nothing, with one exception. After a restore, it can prepare this value to
   give it back, because another device has already changed the field again. When the server is restored once more
   before the value could leave, the device still sends it, as a value given back. Among the others, a change typed on
   the item itself, and that still waits on a device, wins over a value that another device gives back, even one typed
   later, unless the backup held, with its time, a value typed after that change. A value that a device had given back
   before that backup, or had brought when it joined, has no time of its own: only that of the value that it replaced,
   if any. Between two values given back, the first one to sync decides, even when its value is not the last one
   typed. So when the student had changed a value and then put the old one back, the value in between can return, for
   example on a task ticked by mistake. If the restore command was forgotten, a value written since the restore can
   also be replaced. When the server is restored again, from a newer backup than at the last restore that a device
   heard of, this device gives back only what did not change between the two backups. For the rest, the value of the
   newer backup stays, even when this device had a later one. A restore that this device had not heard of does not
   count. A calendar added, or added again, after the backup can be gone from the account too. If the backup has a
   living calendar in its place, that one is back. Otherwise the student adds it again. An app that was not updated
   cannot send a field or a kind that came after it for an item that the account has: it only keeps it. So when the
   backup holds an earlier value of such a field, and the later one is left only on devices with such an app, the
   earlier value stays, also after their update.

   What the student types for all the dates of a repeating event, or for a date and the following ones, is copied by
   the app onto the dates that were changed alone. This copy has no time, so it does not win like a change that waits.
   When another device gives such a date back first, that date keeps its old title, place, notes, colour, day or hour,
   whether the change was typed before the restore, or after it on a device that had not heard of it. The other dates
   show the change. When the other device had cut or ended the series, or deleted the following dates, no other date
   may be left: what was typed then shows nowhere, and is not offered back. Two devices can lose it in the same way
   without a restore, as the [design of repeating events](../../repeating-events/design.md) accepts. Two repairs each
   erased a text typed for one date alone, so it is accepted (point 4 below).
4. Changes not sent yet, when the device is lost, erased, or its app is removed or damaged. This is also true when the
   account had the new value only inside the creation of the item. A text brought back with [Restaurer] is such a change
   until the account has it. If the items of the device are damaged before that, its line goes too.
5. When a device joins an account and both have a value for the same field, the account's value is kept. The
   device's data stays set aside for 30 days, and the last screen says what differed. When an older copy is already there,
   the sheet shows these values before the answer: [Ajouter] erases them, and [Ne pas ajouter] sets them aside in place of
   the older copy ([D04](D04-joining-and-leaving.md)). When the app closes before the last screen is read, nothing says it
   later. The values are then in the copy, or they were on the sheet. In one case the student is not told. What a device
   brings when it joins has no time, so it only fills. If another device writes the same field in the account without having read the value that was
   brought, the value of the other device is kept, even when it was typed earlier. This happens when two devices join one
   after the other and the first has not sent yet, or when an edit was still waiting on a device of the account. It
   concerns a phone and its copy, and also any two devices with the same school timetable, for their subjects, class marks
   and calendars. If the account was empty at the joining, there is no copy either. What the student types after joining
   is not concerned. The student is not told either when the app does not know the field: the account's value is kept,
   and only the data set aside, when there is some, holds the other one.
6. A text already in the account and thrown away by a deletion, for a device that comes back more than 30 days later.
7. A calendar that the server no longer had is added again, or one that stopped gets a new link, and the account already has
   a calendar that works there when the change arrives. Another device did it first, the same phone did before it was put
   back from its own backup, or a restore of the server brought one back. The calendar of the account stays. If the two links
   were different, the second is lost, and the student is not told. The name, the colour and the visibility sent with it are
   kept.
8. No longer happens: the deletion of an event names its tasks, so the texts of those that were not on the screen are
   offered back.
9. After a restore, a change made after the backup that no device holds any more, for example because a phone signed out
   and removed its data before it heard of the restore.
10. A text in a closed line, when its event lives again, after a restore of the server or because it was deleted while signed
    out, and the student deletes that event again on the same device while one of its tasks is offered. The new line takes the
    place of the closed one. The student had closed that line, or the device had, because the item came back with another text.
11. The texts that a device still offers, when somebody else joins an account on it, whatever they answer: the sheet does
    not count these texts. A student who signs in with another login, or who deleted their account and comes back, counts
    as somebody else. So does everybody when the device no longer remembers whose data it holds. The copy set aside does
    not hold these texts. An undo of before that sign-in brings nothing back either.
12. After a restore, a calendar that was removed and added again since the backup becomes the old one again, with the
    name, the colour and the visibility that the old one had in the backup. What was chosen for the new one before the
    restore is lost. If another device removes the old one too, before it has received the new one, loss 13 applies, also
    to a name given after the restore.
13. The removal of a calendar takes it away from every device of the account, as the student is told. It also takes away
    what the device that removes it had not received yet: a name, a colour or a visibility chosen on another device, and
    a copy of the same calendar that another device added, when the account had already put the two together, even if this
    copy was added after the removal. Nothing of it is offered back. A copy that reaches the account after the removal
    stays, with its own name. Personal events, subjects, tasks and marks stay in the account, and find their classes
    again once the calendar is added again.
14. After a restore of the server whose command was forgotten, once new changes have brought the counter of the account back
    to where its devices were. Until then, the first device that is ahead of the server makes it notice, and only loss 3
    applies. From then on nothing notices: a device says that it is up to date, keeps showing what the restore took, and
    misses what the others changed since. What was typed between the backup and the restore is then lost, and not offered
    back. It leaves the device when another device changes or deletes the same item, or when the device compares, because
    the command is run late, the number of items differs, or an update brings a new field or kind. Only an item or a field
    that the account does not have at all stays, and is given back at that comparison. A text typed on another device since
    the restore is also lost, without an offer, when this device deletes the item without having received that text.
15. A text that was brought back, or that joined an event that is back, when the 30 days of its line end while the text still
    waits for the account, and it then loses to another one: (a) only a part of the line had come back; (b) a deletion had made
    the line an ordinary one again after [Restaurer]; (c) the line was open, and the account had refused the text. Until then
    the text is on the screen. It is not offered again.
16. A text that the student brought back twice on one device, because the account had not taken the first copy yet (its
    request was on its way, or the account was full), when they then changed this text in the second copy, or deleted that
    copy. When another device had brought back another text of the same item, the first copy takes that one. The text of the
    student was on the screen until then, and is not offered again. Two repairs each made a new loss, so it is accepted
    (point 4 below).

An item can also **come back**, with the values that the account has for it. This loses nothing that the student had not
deleted, except for a calendar (loss 12): deleted while signed out ([D04](D04-joining-and-leaving.md)), or deleted after
the backup that the server was restored from.

**A text that a student typed and then deleted on the same device is not a loss of this list.** When the account does
not have it, it goes with the item, as it would if this device were the only one, and it is not offered back. The same
is true of a text typed in a task, when its event is deleted. Another device can then make the item show again with the
older text of the account: it had moved the task to another event, it had changed the event, so that the deletion offers
it back, or the item came back as above ([edge case 128](../edge-cases.md)). This never covers a text that the deleting
device did not show: the rules and the numbered losses above apply to that one.

The simulator accepts these cases, and five that other documents settle:

- what the student removed from a device after the warning, and what a device that is signed out keeps until it returns
  ([D04](D04-joining-and-leaving.md));
- one of two copies of a calendar that the student removed: the other one stays ([D05](D05-calendars.md));
- a task that comes without its event, from a device whose tables were emptied ([edge case 46](../edge-cases.md)), or that
  was moving it to an event deleted meanwhile ([edge case 124](../edge-cases.md));
- what the student typed and then deleted on the same device, when the account does not have it
  ([edge case 128](../edge-cases.md));
- what the account refuses, which stays on its device ([edge case 72](../edge-cases.md)).

It accepts no other. It does not play loss 14, because it gives the new epoch at each restore: a rehearsal does
(`mobile/tools/two-phones/restore.e2e-spec.ts`).

A new loss is sorted in this order:

1. Find its shortest story first. Take out each rare thing by hand: a restore of the server, a copied phone, a changed
   clock, a calendar that the server loses, emptied tables, more than 30 days without an answer. Try a full account, a cut
   download and a press during a request in its place. The story decides, not the seed.
2. When only actions of students and ordinary bad network are left (several devices, offline, any order, a lost answer, a
   full account), it is repaired before accounts open, and after that in the next release.
3. When two rare things are still needed, and the repair is not small and clear, it gets a number in the list above. Small
   and clear means one function, no new stored value, a written case that fails without it, and no other written case that
   changes. With one rare thing, it is repaired, unless a decision recorded here accepts it.
4. A repair never brings a loss into a more common story than the one it repairs. When two reviews in a row find a new loss
   made by the repair, it stops, and the loss gets a number.
5. What loses no text, such as a short notice or one line too many, is an accepted case in
   [edge-cases.md](../edge-cases.md). So is a text that its student deleted on the device that showed it. To know, play
   the script again without the other devices: the text must be gone in the same way.
6. A new loss and a repaired fault keep their shortest story as a written case. An alarm about a loss of this list, or a
   false alarm, gets a line in the
   [list of known alarms](../../../../client-core/test/sync/simulator/knownAlarms.ts), with its short script and the
   sentence that covers it. A sentence covers an alarm only when a story with no other rare thing than those it names loses
   the same value in the same way, and when nothing is lost without them. The judge gets a rule only when the same story
   came back three times, with a planted bug that a wider rule would hide. New random scripts play every night, and each
   alarm is sorted in the same way.

## Options considered

| Option | Why not |
| --- | --- |
| The last change to arrive wins | Simplest, no clock at all. An offline phone that wakes up replaces what the student typed yesterday on the laptop. Loses an accepted change after a restore |
| Compare times only, without `seen` | A value the student had already replaced came back in a third of the runs that typed while sending |
| Hybrid logical clocks | The textbook answer when no server orders the changes. We have a server. A clock wrong by days gave 14% wrong results, because it trusts the device's date |
| A clock of the phone that never jumps | 0 wrong when the date is changed, but it restarts with the phone and needs the ordinary clock as well. Can be added later as a new field |
| Ask the student | Students could not answer in the simulated sessions, and the product forbids it |
| Keep both versions as two items | Right for files. For a timetable it doubles an exam |
| Merge the texts (CRDT) | Two half sentences mixed into one note. Made for several people typing together |
| The whole item instead of the field | A colour chosen on the phone would erase a note written on the laptop |
| A change brings a deleted item back | An event the student removed reappears on every device, and has to be removed again |
| After a second restore, drop a waiting repair that has the value of the backup | It saves the later value in one order, and loses the value typed last in the mirror story. Both need two restores |

## Tradeoffs and consequences

- The server keeps, for each field, a version and a time. About 30 more bytes per field.
- The rule can be changed on the server alone, back to arrival order for example, because every device sends the
  same facts. A test switched it halfway through 1,200 histories.
- Forms must save only the fields the student changed. **Today's form of personal events writes them all, and would
  defeat any rule.** It is corrected before sync exists.
- A device that lies about its clock can only harm its own account.
- The discarded text sent to every device was not in the prototypes. It is proven in the simulator before the
  server is written.

## Approval

- D02: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D02-conflict-rules.md` body sha256 `b4a5074b3572`
- D02, amendment (only an edit that wrote the field counts as seen, and an event is offered with all its tasks): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-contract-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #741 at `0920a76a`
- D02, amendment (a seventh loss, two links for one missing calendar): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-calendar-link-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `61ee4093` and #789
- D02, amendment (two rare cases of the second loss, an eighth loss, and what `seen` counts): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-simulator-findings-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `5a97ef2c` in #780
- D02, amendment (two restores in the wrong order in the third loss, and a ninth loss): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-leaving-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  edits applied; mandate: "auto until the end"
- D02, amendment (any two restores that follow each other, in the third loss): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-copied-phone-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  edits applied; mandate: "auto until the end"
- D02, amendment (one rare case where only a copied phone can offer a new text): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-copied-phone-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #827
- D02, amendment (signing out ends the offers of the device, and says so first): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-signout-offer-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `743d7e962`
- D02, amendment (a calendar removed and added again since the backup, loss 12): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-restored-calendar-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D02, amendment (a copy set aside stays when a device joins, and only [Ne pas ajouter] replaces it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `20e5b615`
- D02, amendment (one line for each text of an item, and a tenth loss, the text of a closed line): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-two-lines-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824 at `f8d567f3`
- D02, amendment (the offers follow the data of the device, and an eleventh loss): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-offers-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8f9244446`
- D02, amendment (what a removal of a calendar takes with it, loss 13, and more than two restores): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-calendar-removal-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824
- D02, amendment (values equal to the backup, in the third loss): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-restore-same-value-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824 at `41072f4e`
- D02, amendment (a field never changes, an undo gives back what is unknown): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, edits applied; mandate: "auto until the end"; evidence `main` at `3accc13a3`, #875 at `9216bb361`
- D02, amendment (the undo of a deletion after "keep"): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-undo-after-keep-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  edits applied; mandate: "auto until the end"; evidence `main` at `973889b90`, #887 at `3ba139cb1`
- D02, amendment (what a joining brings gives way to a value sent without having read it, and the student is not told): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-two-joins-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824 at `9c43cb440`
- D02, amendment (only the same person keeps the offers at a joining): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-empty-phone-offers-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8e9f19e7f`
- D02, amendment (a second link for a calendar that the account has back): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-second-link-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `bf99b9832`
- D02, amendment (the words of the second and third losses: what the account knew, a creation sent with its own time, and a
  change that still waits after a restore): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-second-loss-words-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `e99c9d156`
- D02, amendment (a field that an app does not know, in the third and the fifth loss): approved by advisor (Claude Opus
  5.6 xhigh, task repeat-gate-oldApp-r1, round 1), 2026-12-25, verdict `approve_with_edits`, required edits applied;
  mandate: "hey can we go further and auto until the end this project"; evidence #906 at `d7b8e1381`
- D02, amendment (the sheet shows the values that no copy will hold): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-kept-differences-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `ff2cf6b9f`
- D02, amendment (a restore whose command was forgotten, loss 14): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-restore-forgotten-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `92b7923f7`, #923 at `79b3cef36`
- D02, amendment (a creation and its edit that go in two messages): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-cut-creation-r1, questions A to D), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `3ce22c5bf`
- D02, amendment (the later change that comes after 180 days, a wrong time that is taken over, and an item given back): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-cut-creation-r2, round 2), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8533a2abc`
- D02, amendment (a text that was brought back and lost to another one is offered again, and the line remembers that it was
  restored): approved by advisor (Claude Opus 5.6 xhigh, task advisor-restored-marker-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence #926 at `d9c6a87b3`
- D02, no new rule (the line of a text that was brought back stays hidden, and waits for the page of its item): approved by
  advisor (Claude Opus 5.6 xhigh, task advisor-restored-marker-r2, round 2), 2026-12-25, verdict `approve_with_edits`;
  mandate: "auto until the end"; evidence #926 at `8f4f9c1fa`
- D02, no new rule (loss 4 also covers a text that was brought back and not sent yet): approved by advisor (Claude Opus 5.6
  xhigh, task cloud-sync-server-1-advisor-restored-marker-r3, round 3), 2026-12-25, verdict `approve_with_edits`; mandate:
  "auto until the end"; evidence seed 9615 of `--offers` at `34c35703d`
- D02, amendment (a calendar added, or added again, after the backup, in the third loss): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-refused-calendar-restore-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `584de508a`
- D02, amendment (an undo puts back what the phone keeps without showing it): approved by advisor (Claude Opus 5.6 xhigh,
  task repeat-gate-oldApp-r2, round 2), 2026-12-25, verdict `approve_with_edits`, required edits applied; mandate: "hey
  can we go further and auto until the end this project"; evidence #906 at `d7b8e1381`
- D02, amendment (an undo writes nothing in the account of another person, and works once): approved by advisor (Claude
  Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-undo-once-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `b31f03933`
- D02, amendment (an event to which a task was moved since counts as a text not seen): approved by advisor (Claude Opus 5.6
  xhigh, task repeat-gate-queue-order, round 2), 2026-12-25, verdict `approve_with_edits`, required edits applied;
  mandate: "hey can we go further and auto until the end this project"; evidence #964 at `018d09e0b`, `main` at `72bff579f`
- D02, amendment (a task moved to an event already deleted is deleted too, and offered back): approved by advisor (Claude
  Opus 5.6 xhigh, task repeat-gate-move-to-deleted, round 1), 2026-12-25, verdict `approve option 1`, all texts applied;
  mandate: "hey can we go further and auto until the end this project"; evidence `main` at `3a2d69963`
- D02, amendment (a deletion brings a text that this device never received, and another one typed here waits: both are
  offered): approved by advisor (Claude Opus 5.6 xhigh, task advisor-two-texts, round 1), 2026-12-26, verdict
  `approve_with_edits`; mandate: "auto until the end"; evidence `main` at `3a2d69963`, #979 at
  `2216f071f`
- D02, amendment (a task whose event the account no longer knows, edge case 124): approved by advisor (Claude Opus 5.6 xhigh,
  task advisor-eventless-task, round 1), 2026-12-26, verdict `approve_with_edits`; mandate: "auto until the end"; evidence
  `main` at `3e38d7cb7`, #980 at `1b70d60f1`
- D02, amendment (`seen` counts nothing that came while a change of the same field waited, and loss 2(a) with it): approved by
  advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-hidden-value-r1, round 1), 2026-12-26, verdict
  `approve_with_edits`; mandate: "auto until the end"; evidence #984 at `51b64db51`
- D02, no change of meaning (a deletion opens a line that waits for the account): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-asked-again-r1, round 1), 2026-12-26, verdict `revise`; limit in `design.md`: a text that is in a closed line too, or
  that came back as a part of one, stays there without a notice, and is gone when only a part had come back and the 30 days of
  that line end before the account answers; mandate: "auto until the end"; evidence `main` at `bea2e9988`
- D02, no change of meaning yet (a text brought back twice before the account has answered, then one copy changed): advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-line-limit, round 1), 2026-12-26, verdict `revise`: the loss is
  not accepted, and is repaired in the next pull request, before accounts open; mandate: "auto until the end"; evidence
  #1005 at `fe2cf49e2`
- D02, amendment (how a new loss is sorted, and loss 15): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-line-limit, round 1), 2026-12-26, verdict `approve_with_edits`, all edits applied; mandate:
  "auto until the end"; evidence #1005 at `fe2cf49e2`
- D02, no change of meaning (a short notice for a text of an event that was brought back, edge case 125): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-line-limit, round 1), 2026-12-26, verdict `approve_with_edits`;
  mandate: "auto until the end"; evidence #1005 at `fe2cf49e2`
- D02, amendment (loss 2, case (c), the name of a calendar): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-line-limit, round 1), 2026-12-26, verdict `approve_with_edits`, required edits applied;
  mandate: "auto until the end"; evidence #1005 at `fe2cf49e2`
- D02, amendment (loss 3, a value in the backup without its time): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-moved-text, round 1), 2026-12-26, verdict `approve_with_edits`, required edits applied;
  mandate: "auto until the end"; evidence #1007 at `631699a95`, `main` at `2a572b732`
- D02, amendment (a text deleted on the device where it was typed, edge case 128): approved by advisor (Claude Opus 5.6
  xhigh, task cloud-sync-server-1-advisor-moved-text, round 1), 2026-12-26, verdict `approve_with_edits`, required edits
  applied; mandate: "auto until the end"; evidence #1007 at `631699a95`, `main` at `2a572b732`
- D02, amendment (loss 15 widened, loss 16): approved by advisor (Claude Opus 5.6 xhigh, task
  93f77451-b3dc-4964-acdb-7c01836b1caf, key `advisor-three-losses-r1`, round 1), 2026-12-26, verdict `approve_with_edits`;
  mandate: "auto until the end"; evidence `main` at `966885e75`, #1019 at `119dc03c2`. Loss 16 ends with a number by point 4:
  its two repairs (#1017) each made a new loss
- D02, amendment (a later move stays when the event that the task had gone to is deleted): approved by advisor (Claude
  Opus 5.6 xhigh, task cloud-sync-server-1-advisor-moved-task, round 1), 2026-12-26, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `9f1be8882`
- D02, amendment (the deletion of an event names its tasks, loss 8 repaired): approved by advisor (Claude Opus 5.6 xhigh,
  task 93f77451-b3dc-4964-acdb-7c01836b1caf, round 1), 2026-12-26, verdict `revise`, option C chosen; mandate: "auto
  until the end"
- D02, amendment (a value of the backup given back after a second restore in loss 3, and point 6 of the sorting): approved by
  advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-stop-sorting-r1, round 1), 2026-12-29, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `dd9bec5ba`, run 52440245001 at `58e8ec535`
- D02, amendment (a change made for all the dates, and a changed date given back after a restore, in loss 3): approved
  by advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-release-run-loss-r1, round 1), 2026-12-29,
  verdict `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence seed 1008634157, run
  52472857475 at `53f3bdbf1`
