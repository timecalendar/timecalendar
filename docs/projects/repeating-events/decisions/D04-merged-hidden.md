---
kind: decision
id: D04
status: approved
traces-to: [P04]
---

# D04: Merged as it is built, hidden, and 4.0.0 never waits for it

## Context and evidence

4.0.0 is the first public version with accounts, planned between February and June 2027 after four weeks of tests with real people. Its sync already
keeps a field and a kind that it does not know, shows nothing of them, sends only what it knows, and downloads the account again after an update. It
drops a new part inside a field that it knows.

Releases are made from `main`, without a release branch. Whatever is merged before the 4.0.0 candidate goes into it, and whatever is merged after it goes
in with its next repair.

No public app speaks to the account yet. The version 3 app has no account.

## Choice

**Each ticket is merged when it is reviewed and tested, before 4.0.0, with "Répéter" hidden by a switch of the server.** Cloud sync goes first: a
ticket that touches the account starts after the joining work of its area ([roadmap](../roadmap.md#what-may-be-merged-when)).

**The phone knows series whole or not at all.** T04 holds the migration of the phone database and makes the phone say format 2, in one pull request. T05
is merged right after it: both are reviewed and green before the first merge, and no build or update of the phone is made from a commit between the two.
Until T04 the phone says format 1. The website says it until T07.

**A phone version with T04 goes out through the stores, never over the air,** like every version that adds a migration or raises the format. From the
merge of T04 on, an older public version can only be repaired by a new store version. If 4.0.0 leaves without series, T04 is therefore merged when the
next store version is prepared, not before.

**The quiet period.** From the day the first production candidate is given to the team until 4.0.0 is available to everyone in both stores, nothing of
this project that changes the sync engine, the contract, the server's sync, the phone database or a screen that reads events is merged. Repairs of
4.0.0 are built from `main`, so a tag protects nothing.

**If the quiet period starts before T05 is merged and its checks are green,** 4.0.0 leaves without series and says format 1. The table below then
applies, and the last part of [T10](../epics/E01-repeating-events/T10-joining-and-bringing-back.md) is built before the switch opens.

**The switch hides one thing:** the line "Répéter" on an event that has no rule. Showing, changing, stopping and deleting a series are never behind it,
and the server never refuses a series because of it. It has one value for the phone, with the lowest version that may offer it, and one for the website.
Both are off when nothing is known.

**It opens** in production on the website first, while accounts are closed there: a series then lives in one browser, and no phone can receive it. Accounts
open in production only with a phone version that has T05 and T10. On the phone it opens with that version, when the QA of the epic is green. The lowest version of the phone contains T04, T05, T06 and T10. 4.0.0 can be that version. If 4.0.0 is reviewed by Apple with the switch closed, the lowest version is the first one reviewed with
"Répéter" visible. The owner decides each opening. From the first one, students have series, and the contract only goes forward.

## Only if 4.0.0 leaves without series

**The data is chosen so that it is safe without knowing them:**

| On an app that was not updated | What happens |
| --- | --- |
| Sees a series | Its first date, as a simple event |
| Sees a changed date | A simple event, on the right day |
| Changes the title or the hour of the first date | The whole series changes. The rule, the hidden days and the changed dates stay |
| Moves the first date to another day | The hour changes for the whole series, the days do not. That app shows the event on the day it typed |
| Removes or changes only the first date, on an updated device | It still shows the first date, next to the changed one |
| Deletes the first date | The series is deleted everywhere, and offered back for 30 days on each device. The changed dates stay as simple events |
| Deletes the second part of a series that was cut | It is offered back on each updated device. Until then the first part goes on, with its old hour |
| Deletes a changed date | It is gone everywhere, and the original date does not come back |
| Adds a task on the first date | It shows on the first date |

**The test that proves it** runs one device with the old format in the simulator of the sync, in CI. It runs in every case, for the test phones and
the open tabs.

## Options considered

| Option | Why not |
| --- | --- |
| Hold everything until the candidate is tagged | Repairs of 4.0.0 come from `main`, so the code would enter it anyway, less tested. Branches would live for months on files that move |
| Only the fields in 4.0.0 | An app that knows a series and cannot change it is as limited as one that does not know it |
| Make 4.0.0 wait for the feature | Delays the launch |
| Require the update to sync | Pauses the sync of every student who did not update, for a feature most of them do not use |
| The website only once the phones have it | Accounts are closed until then, so no phone can receive a series. Students of the website would wait for nothing |

## Tradeoffs and consequences

- The sync changes shortly before the first public version with accounts. The merges stop at the quiet period, and the release run of
  [Cloud sync](../../cloud-sync/roadmap.md#after-delivery) is played after the last merge that changes the engine, the contract or the storage.
- If 4.0.0 leaves without series, a student who updated one phone and not the other sees one date on the old one, and that app also offers back the series
  that was just deleted on it.

## Approval

- D04: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `a015dc845914` (without this section)
- D04, amendment (format 2 with the migration, store versions): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `3efe43abee4f` (without this section)
- D04, amendment (the website opens first, while accounts are closed): approved by human (owner), 2026-12-28; T3 Code thread of the project: "go ahead if you want to add repeating events to everyone
  just know we'll launch v4 rollout in the stores in a few weeks so it will be only available on web"
- D04, amendment (the release run of the simulator in the place of the quiet nights): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-stop-sorting-r1, round 1), 2026-12-29, verdict
  `approve_with_edits`, all edits applied; the approval of Cloud sync that this follows ([its roadmap](../../cloud-sync/roadmap.md#after-delivery))
