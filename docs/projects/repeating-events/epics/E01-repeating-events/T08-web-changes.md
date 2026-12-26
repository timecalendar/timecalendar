---
kind: ticket
id: T08
epic: E01
status: planned
traces-to: [P02, P03, D02, D03, D05]
depends-on: [T03, T07]
size: M
confidence: medium
---

# T08: One date, the following ones or all, on the website

## Outcome

On the website, a student corrects or removes one date, the following ones or all, and one "Annuler" takes the whole action back.

## Scope

- The question on saving and deleting (`scope-delete`, [R5](../../screens.md#r5-this-event-the-following-ones-all)), as a page of the panel, with the `ChoiceRows` of T11.
- What `planSeriesEdit` returns, written in one transaction, and one undo for all of it, references included.
- Tasks on one date. The website has no exam mark on a personal event: it shows and keeps the one set on the phone.

## Definition of done

- The answers offered are those of [D03](../../decisions/D03-this-following-all.md), from the shared function.
- Undo after each answer gives back the same calendar, tasks included.

## Acceptance and verification

- The examples of T03 through the store of the website.
- Delete a series with a changed date and its task, undo, then change all: the changed date follows as before the deletion.
- The event changes in another tab while the question is open: the answer applies to the event as it is now.
- A task is being typed on 22 October while another device makes the event weekly from the 15th, then stops it with "Jamais" on its first date: the text keeps its date, and nothing saves it on the 15th.
- The details of 22 October are open while another device makes the event weekly from the 15th at another hour, or hides the 22nd: they stay on the 22nd, or close when this date is gone.
- A text typed in a task while the event changes elsewhere never guesses:
  1. The name of the date, or the id of an event that shows once, chooses the field where a new text shows. It never chooses where the text is written.
  2. Closing saves it only on the event and the day it was typed on. Anywhere else it waits in its field until the student presses, or types in it again. The message shows at the first refusal.
  3. Only the write transaction decides. When it refuses, the text stays and the usual message says so.
  4. An edited text belongs to its task by id: it never goes to another task, and a removed task is made again only on an event that still exists and shows once.
  5. What the student submits, or deletes with the event, goes to the event on screen, and an edit whose task is gone never blocks a deletion.
- Playwright: change one date, all, delete the following ones, undo.

## Product QA

QA: required, before the merge. With the keyboard only, and at 390 pixels.

## Likely work sites and reading

- `web/src/modules/calendar/components/PersonalEvents/`, `components/SessionScopeDialogUI.tsx`, `store/{workspaceEdits,workspaceWriter,taskEdits}.ts`

## Size and confidence drivers

The undo of an action that touches several records.
