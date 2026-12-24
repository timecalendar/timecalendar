---
kind: ticket
id: T12
epic: E02
status: in-progress
traces-to: [P07, P08, D06, D09]
depends-on: [T03, T11, T08]
size: M
confidence: high
---

# T12: [timecalendar] Hide a class on the website

## Outcome

From a class, a student hides this one or every class with that name, can undo, and finds the list of hidden classes.

## Scope

- Menu on a class, dialog for the scope, undo, list with "show again", button with a count.
- Exam marks take the same stored shape, with a copy of the class, and follow it when it moves.
- A new mark on a class gets the key of [D06](../../decisions/D06-class-identity.md), made from the whole id and title of
  the school, never from cut texts.
- Classes of every calendar are searched, hidden calendars included, once the saved calendars are loaded.
- Hidden classes leave the grid, the agenda, the search and the printed page.
- Texts in French and English, focus returned after each dialog.

**Depends on:** marks are rows of the store of T11, and a class is found again by T08. Its product QA uses the test feed of T03.

## Definition of done

- An exam mark made today by id receives the copy of its class once, without loss. Its key never changes, so undo, an open
  sheet and an old tab still reach it.
  - Its id may be cut at 300 characters: compare it with the cut id of each class.
  - The copy is filled only when exactly one class of all saved calendars matches, inside the write, after the import and
    before the edit. It is not a step of undo. A copy is never made from cut texts.
  - With no match, or several, the mark still applies by its id, as today, and never receives "hidden".
- A screen hands over the class, not a key. The write finds every record that applies and changes them all.
- Undo does not leave a "cleared" value that masks an older mark on the same class.
- What a page of T11 can do after the update, and after a return to T11, is decided, written and tested.

## Acceptance and verification

- The table of cases of the package runs in the web tests.
- Stories with interactions for dialog and list, Playwright journey for hide, undo, reload.

## Product QA

QA: required. On a local environment, hide and mark classes of the test feed, then serve the version where they moved.

## Likely work sites and reading

- `web/src/modules/calendar/components/SessionScopeDialogUI.tsx`, `EventDetailSheet/`, `SubjectsManagerSheet/`
- `web/src/modules/calendar/business/workspaceEvents.ts`, `searchEvents.ts`
- [X03](../../research/X03-web-store-and-parity.md) section 4.4

## Size and confidence drivers

Dialog and sheet exist in the design system. The rules come from the package.
