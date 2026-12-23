---
kind: ticket
id: T31
epic: E03
status: planned
traces-to: [P02, P08, D02, D05]
depends-on: [T27]
size: M
confidence: medium
---

# T31: [timecalendar] A text thrown away by a deletion is offered back

## Outcome

When a deletion throws away a text the student typed on another device, each device that held the item says it once and [Restaurer] brings back the event with its tasks. Before a calendar is deleted, the student reads what will disappear and where.

## Scope

- Two sentences: one on the device where the text was typed, one on the others.
- The offer is saved in the same transaction as the deletion, before the text is removed.
- One line on the next opening, and the entry kept for 30 days on the account screen. It closes by itself when another device restored the item.
- The restored item is a new one with its tasks, under ids computed from the old ones, so that two devices that both restore write the same item.
- The dialog that deletes a calendar, from [screens.md](../../screens.md): all devices of the account when signed in, the number of tasks that lose their class, and [Masquer plutôt].
- Signed in, removing or renaming a calendar is an edit of the account. The phone calls neither `POST /v1/calendars/delete` nor the shared rename.

**Depends on:** the deletion that carries the discarded text arrives in T27.

## Definition of done

- A device shows the line once for one deletion, also after a kill or a full download.

## Acceptance and verification

- Typed here and deleted elsewhere, deleted here and typed elsewhere: event with edits, with new tasks, both. Restore offline. Restore on two devices: one item. A device back after 30 days.
- Removing and renaming, signed in and signed out: which requests leave the phone.

## Product QA

QA: required. Two devices on preprod, one offline.

## Likely work sites and reading

- [D02](../../decisions/D02-conflict-rules.md), [screens.md](../../screens.md)

## Size and confidence drivers

If the project grows, keep the line and remove [Restaurer]: the product document allows it.
