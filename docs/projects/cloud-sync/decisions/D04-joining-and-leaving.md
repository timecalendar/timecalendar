---
kind: decision
id: D04
status: approved
traces-to: [P01, P02, P03, P05]
---

# D04: Joining asks one question, only when it would add or erase something

## Context and evidence

A device that signs in may already hold a timetable and months of typed data. It may be the
student's second phone, a sibling's tablet, or the right phone with the wrong account.

- The usual second device already has the same school timetable, imported by hand
  ([R06](../research/R06-edge-cases.md)).
- **The same school timetable does not prove the same person.** Two siblings or two classmates have
  the same one. Three of the four designs would have sent one student's notes into another's account
  ([A04](../research/A04-attack-independent.md), attack 1).
- Simulated students could not answer "which version do you want to keep?". They could answer "is
  this yours?" ([A03](../research/A03-attack-by-student-first.md)).
- The owner decided that signing out on a phone asks: keep the data on the phone, or remove it.

## Choice

### Before joining

Signing in creates nothing on our server. The app reads the account, puts it in a **separate staging
table**, and compares. **Nothing the student typed leaves the device, and nothing in the account
changes, until this step is settled.** To recognise a school timetable imported twice, the app sends
the tokens of its calendars, which the server issued. The answer names the matching calendars of
this account only. Nothing is stored.

| Situation | Result |
| --- | --- |
| The account exists, and the device holds nothing it lacks | Joins without a question, except in the next row |
| Values differ, and an older copy is already set aside | The same sheet. It shows these values, because no copy will hold them |
| The device was using this same account | Resumes without a question |
| The device holds a calendar, or anything typed, that the account lacks | **One sheet:** [Ajouter], [Ne pas ajouter] and a way to cancel, with the method, the address, and names and counts on both sides |
| The account does not exist yet, whether the device holds something or not | The same sheet. It says the account is empty and asks whether another method was used before |
| The data comes from another account | The same sheet, with a title that says so |

A field that has another value on the device is a difference, not something the account lacks. When the joining
sets a copy aside, it opens no sheet and the last screen says it. When an older copy is already there, no second copy is
made, so the sheet opens and shows these values before the answer. This is no choice between two versions: the account's
value is kept whatever the answer.

"Another account" means another person: beside the account, the device keeps the fingerprint of the login that joined
it, because a restore can give the same student an account with another number. This copy stays on the device and is
erased with what the device remembers of the account.

The account row is created by an explicit call when the student confirms, never by signing in and
never by a sync. **That call names the person of the sheet,** by a fingerprint of the login. If somebody else signed in
meanwhile, in another tab for example, nothing is read or created, joining stops, and the device keeps its data. The same
holds when the account exists already: the two answers about the account, reading it and starting it, name their person. The device looks at its own
storage too. A joining remembers whose data the device held when it began. When another tab gave the storage to somebody
else, or signed out, joining stops the same way: nothing is written, and nothing is erased but the pages that this
joining had downloaded itself. When the other tab joined for the
same person, joining begins again, and ends without a question if the account is the same. [Annuler] ends the session and
leaves both sides unchanged. A sign-in never confirmed is erased from Keycloak after 30 days.

### What joining does

Everything below happens in **one local transaction**. A crash leaves the device as it was before.

- Same record id on both sides: one record.
- Same school timetable: one calendar ([D05](D05-calendars.md)). Subject settings and marks on a
  class meet through their natural keys ([D06](D06-class-identity.md)).
- Personal events meet only when title, start, end and place are all equal, and their descriptions are equal or one
  is empty. Each event meets only one other event. When several could meet, those with the same description meet first.
  Everything else stays separate. Tasks are never combined: a duplicate can be deleted, a wrong fusion cannot be undone.
- An event of the device that holds a field the app does not know is never put together with an equal one: the two
  stay. The app cannot say that they are the same. What waits for an update is something the account lacks, so it opens
  the sheet.
- When both sides have a value for the same field, **the account's value is kept**. Fields the account
  has never set are filled from the device. The student is told how many values differed and can
  compare them. This is about the account as it was read at that moment. For a value that another
  device sends later, see loss 5 of [D02](D02-conflict-rules.md).
- A field the account has cleared on purpose stays cleared.
- Tasks that existed only on the device go after the account's tasks, in their own order.
- The texts thrown away by a deletion that this device still offers stay on it only when the same person joins. Otherwise
  they end, also with [Ajouter] ([D02](D02-conflict-rules.md), loss 11). They open no sheet, are not counted on it, and
  enter the account only with [Restaurer].

### The copy set aside

Joining an account that already holds data, and [Ne pas ajouter], first save a **copy of the device's data on that device,
for 30 days**. It is saved in the same transaction, in tables that sync never reads. It is never sent to our server and
never merged by itself. **There is one copy.** [Ajouter], and a join without a question, never replace one that is already
there. The values that differ are then erased, and the sheet shows them first. [Ne pas ajouter] replaces it, and says so
first, with its date: on a phone in the question that confirms it, on the website under the button. A copy that no sheet named stays: the device then holds nothing that the account lacks, and no
value that differs. The copy can be part of the system backup of the
student's own phone. The app erases it at the first start after 30 days, also on a phone restored from a backup. The
sign-out screen offers to put it back. On the website, only when it does not come back by itself
([D08](D08-web-session-and-storage.md)). So does the account screen of a phone when nobody is signed in, also after a deleted
account. There it always asks first. Putting it back happens after signing out: it replaces what the phone shows, and the
phone then counts as never signed in, so the next sign-in asks the question again. It never changes the account. The copy
does not hold the texts that a deletion threw away. Putting it back ends the offers of this device, so it asks like "remove".

### Leaving

| Action | On this device | In the account and elsewhere |
| --- | --- | --- |
| Sign out, keep | What is waiting is sent first. If that fails, the sheet says how many changes are not in the account. Everything stays. Changes waiting and later edits are remembered, and sent if the student signs in again to the same account. Deletions made while signed out are not sent: those items come back. A text thrown away stays offered on this device and is not counted. | Nothing changes |
| Sign out, remove | Waiting edits are sent first. **If anything on this device is still not in the account, waiting, refused, or a text thrown away by a deletion that this device still offers,** the screen says how many and asks. Then timetable, typed data, drafts, copy set aside, widget content, planned reminders, push registrations and tokens are erased | Nothing changes |
| Sign out on the web | Always removes, with the same warning | Nothing changes |
| Session ended by us or by Keycloak, on a phone or in a browser that keeps the account | Nothing changes. Edits wait. One sign-in resumes | Nothing changes |
| The same, in a browser page that keeps nothing | The page empties itself and says how many edits were not sent ([D08](D08-web-session-and-storage.md)) | Nothing changes |
| Sign in with another account in a browser that keeps one | One question: remove the first account's data, or cancel, which ends the new session ([D08](D08-web-session-and-storage.md)) | Nothing changes |
| The account was deleted, from this device or another | A phone or tablet keeps its data and the texts it still offers. What waited to be sent is not sent any more. A browser removes its copy ([D10](D10-privacy-deletion-retention.md)) | Everything is erased |
| Sign in with another account after keeping | The sheet, with its "another account" title. The texts still offered end | Only what the student adds |

**Every request names its account,** and the server refuses it when the session belongs to another person. An old
browser tab of one student can therefore never write into the account of the next. Work that started before a sign-out
carries the number of its session and is ignored if it finishes later: a late answer, a widget refresh or a push
registration cannot write into the next session.

## Options considered

| Option | Why not |
| --- | --- |
| Always merge silently | Puts a sibling's or a classmate's notes into an account, where they cannot be sorted out again |
| Silent when the school timetable is the same | The same error, on the most common shared tablet |
| Always ask | Adds a question for an empty phone, where nothing can go wrong |
| Ask which side to keep | A choice between two losses, before the student has seen either |
| Undo a merge in the account | Another device may already have edited the merged data. A local copy is honest and simple |
| Combine tasks with the same text | "Réviser" may exist twice on purpose |
| Two states only, forgetting edits after a sign-out | A student who signs out for a term, then returns, would see months of edits replaced by old values |

## Tradeoffs and consequences

- A returning student may see an item reappear that they deleted while signed out. This is safer than
  a phone cleaned before being handed over that empties the account at the next sign-in.
- An event typed separately on two devices with a different place stays twice. The student deletes one.
- The copy needs free space for 30 days, about the size of the local database. When there is no
  room, joining stops with a message and nothing changes.

## Approval

- D04: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D04-joining-and-leaving.md` body sha256 `7093648a3b90`
- D04, amendment (starting an account names the person of the sheet): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-contract-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #741 at `0920a76a`
- D04, amendment (another account in a browser that keeps one): approved by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-one-account-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence: review R6, round 2, in the
  [receipt](../delivery-receipt.md)
- D04, amendment (signing out ends the offers of the device, and says so first): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-signout-offer-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `743d7e962`
- D04, amendment (a copy set aside stays when a device joins, and only [Ne pas ajouter] replaces it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `20e5b615`
- D04, amendment (a page shows one calendar in its whole life): approved by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-after-round-3-attempt-2, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence: review R6, round 3, in the
  [receipt](../delivery-receipt.md)
- D04, amendment (what a joining and a deleted account do to the offers): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-offers-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8f9244446`
- D04, amendment (what a joining brings gives way to a value sent without having read it, and the student is not told): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-two-joins-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #824 at `9c43cb440`
- D04, amendment (only the same person keeps the offers at a joining): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-empty-phone-offers-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8e9f19e7f`
- D04, amendment (a joining also stops when another tab gave the storage to somebody else): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-empty-phone-offers-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8e9f19e7f`
- D04, amendment (the sheet shows the values that no copy will hold): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-kept-differences-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `ff2cf6b9f`
- D04, amendment (an event that holds an unknown field is never put together with an equal one): approved by advisor
  (Claude Opus 5.6 xhigh, tasks repeat-gate-oldApp-r1 and repeat-gate-oldApp-r2, rounds 1 and 2), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "hey can we go further and auto until the end this project";
  evidence #906 at `d7b8e1381`
- D04, amendment (on a phone, [Ne pas ajouter] says what it does in a question of its own): asked by the owner,
  2026-12-27, who wanted less text on the sheet
