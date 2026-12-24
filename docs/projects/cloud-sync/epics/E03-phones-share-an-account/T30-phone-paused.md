---
kind: ticket
id: T30
epic: E03
status: planned
traces-to: [P02, P06, P08, D02, D05, D11, D12]
depends-on: [T50, T52]
size: L
confidence: medium
---

# T30: [timecalendar] The student understands what sync does with their data

## Outcome

When the session has ended or the app is too old, Home and the account screen say so, with the date and what happens to the edits. When a deletion throws away a text typed on another device, each device that held the item offers it back once. Before a calendar is deleted, the student reads what will disappear and where.

## Scope

*When sync stops*

- States and texts of [screens.md](../../screens.md): session ended, app too old, paused by us, no network, items refused. A problem on our side shows on the account screen only.
- One tap to sign in again.
- An item that cannot be synced says why, where it is edited.

*A text thrown away by a deletion*

- Two sentences: one on the device where the text was typed, one on the others.
- This ticket shows the text and restores it. T26 saves it, in the same transaction as the deletion.
- One line on the next opening, and the entry kept for 30 days on the account screen. It closes by itself when another device restored the item.
- [Restaurer] creates a new item with its tasks, under ids computed from the old ones, so that two devices that both restore write the same item.

*Deleting a calendar*

- The dialog from [screens.md](../../screens.md): all devices of the account when signed in, the number of tasks that lose their class, and [Masquer plutôt].
- Signed in, removing or renaming a calendar is an edit of the account. The phone calls neither `POST /v1/calendars/delete` nor the shared rename.

**Depends on:** the states and the stand-in of T50, the table of texts offered back of T52. T56 connects them.

## Definition of done

- No state covers the screen, sends a notification or uses a pop-up.
- A device shows the line once for one deletion, also after a kill or a full download.

## Acceptance and verification

- Each state in a story and in a test. Screen reader on the line of Home.
- Typed here and deleted elsewhere, deleted here and typed elsewhere: event with edits, with new tasks, both. A device back after 30 days.
- Removing and renaming, signed in and signed out: which requests leave the phone.

## Product QA

QA: deferred-to-epic E03. T56 runs it on two phones. The dialog that deletes a calendar without an account is checked here, on an emulator.

## Likely work sites and reading

- `mobile/src/features/home/`, the line of the last update, `mobile/src/features/account/`, `calendar-sources/`
- [screens.md](../../screens.md), everyday states and session ended, [D02](../../decisions/D02-conflict-rules.md)

## Size and confidence drivers

Display of states that T50 lists. If the project grows, keep the line and remove [Restaurer]: the product document allows it.
