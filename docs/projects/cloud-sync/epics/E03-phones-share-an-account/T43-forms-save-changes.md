---
kind: ticket
id: T43
epic: E03
status: planned
traces-to: [P02, P08, D02, D03, D05]
depends-on: [T19, T09, T10]
size: L
confidence: medium
---

# T43: [timecalendar] A form saves only what the student changed

## Outcome

Every edit of the six kinds of data goes through one function, and a save touches only the fields the student changed. A text being typed stays when the data changes behind it.

## Scope

- One write function for calendars, personal events, tasks, subjects, hidden classes and exam marks, with the interface of T19. It names the fields that changed. There is no queue yet.
- The forms of personal events and of subjects save only the changed fields and keep what is typed.
- Undo restores only what its action changed. "Reset all subjects" resets only the subjects known on this phone.
- Positions of tasks allow an insertion between two others. A run of equal positions is spread when needed.
- A migration that only adds columns: a random `subscription_id` and a colour for each calendar. The present key stays the id of the server's calendar.
- In tests only, database triggers record every write to a table of the six kinds. A write outside the function fails the test.

**Depends on:** it uses the interface of T19, over the tables left by T09 and T10.

## Definition of done

- No screen or import writes one of the six kinds directly.
- A student sees no difference, except that typed text is no longer replaced.

## Acceptance and verification

- Cases 37 to 40 of [edge-cases.md](../../edge-cases.md), each as a test on real SQLite.
- Update from v4.0 with a full database, return, and update again.
- Time of a save with 6,000 records, before and after.

## Product QA

QA: required, because every save of the app goes through it. The existing journeys, with an edit from another screen while a form is open.

## Likely work sites and reading

- [X05](../../research/X05-mobile-capture-spike.md) section 1, the list of all write paths
- `mobile/src/features/personal-events/form/build.ts:16`, `data/repository.ts:53`
- `mobile/src/features/subject-customization/ui/subject-editor-screen.tsx:51`
- `mobile/src/db/schema.ts`, `legacy-migration.ts:195`

## Size and confidence drivers

The write paths are listed. Tasks are also written from the repository of personal events, which is easy to miss. This ticket can reach v4.0 by an update before T24 is merged.
