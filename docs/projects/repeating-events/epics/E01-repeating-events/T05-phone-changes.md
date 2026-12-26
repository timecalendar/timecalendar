---
kind: ticket
id: T05
epic: E01
status: planned
traces-to: [P02, P03, D02, D03, D05]
depends-on: [T03, T04]
size: L
confidence: medium
---

# T05: One date, the following ones or all, on the phone

## Outcome

On the phone, a student corrects or removes one practice, the next ones or all of them, with the question their system would ask.

## Scope

- The form opened from a date holds the values of that date.
- The question on saving and deleting (`scope-delete`, [R5](../../screens.md#r5-this-event-the-following-ones-all)): the confirmation dialog of iOS, a Material dialog with radio buttons on Android.
- What `planSeriesEdit` returns, written in one local transaction.
- Tasks and the exam mark on one date, from the details, the quick add, the hub and the attachment of a task to another event.
- The sentence about the tasks that go away, with their number.

## Definition of done

- Merged right after T04, both reviewed and green before the first merge. No build or update of the phone is made between the two ([D04](../../decisions/D04-merged-hidden.md)).
- Nothing is written before an answer, and closing the question returns to the form with everything typed.
- The answers offered are those of [D03](../../decisions/D03-this-following-all.md), from the shared function.

## Acceptance and verification

- The examples of T03 through the real database of the phone.
- A task added on 22 October shows on that date only, in the details, on Home and in the hub.
- A deletion from the list of personal events and by swipe asks the same question.
- An open screen acts on the event it showed ([Design](../../design.md)), on the phone and on the website: tests for each way another device can give its name to another event, in one sync and in two,
  and random changes judged by what the student saw.
- Maestro, on both systems: change one date, then all, then delete the following ones.

## Product QA

QA: required. Both systems, with VoiceOver and TalkBack: focus enters the question, each answer is read whole, and Android's back button closes it.

## Likely work sites and reading

- `mobile/src/features/personal-events/`, `mobile/src/features/event-checklists/data/`, `mobile/src/features/class-marks/data/edits.ts`, `mobile/src/components/chrome/`
- [D05](../../decisions/D05-native-controls.md)

## Size and confidence drivers

Every place that writes a task must first make the date an event of its own.
