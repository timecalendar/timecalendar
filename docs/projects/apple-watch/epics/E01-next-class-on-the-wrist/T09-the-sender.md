---
kind: ticket
id: T09
epic: E01
status: planned
traces-to: [P03, P04, D01]
depends-on: []
size: M
confidence: medium
---

# T09: The iPhone can talk to a watch

## Outcome

The iPhone app has a small module that gives bytes to the watch. It knows nothing of timetables, and does nothing when there is no watch app.

## Scope

- `mobile/modules/watch-link`, an Expo module around `WCSession`: the three ways to send of the [design](../../design.md#data-and-contracts), the compression, and what is left of the budget of the day.
- What the JavaScript can ask: is a watch paired, has it the app, is our widget on the face, is it reachable, and which revision it holds (in every build). An event when one of them changes.
- In test builds only, it also receives the steps that the watch recorded, by the application context of the watch, because the simulator does not support `transferUserInfo`. It gives them to the JavaScript.
- The session starts with the app, also when a message starts it without a window.
- Android and the tests get an empty version.

## Definition of done

- Without a paired watch, or in a build without a watch app, every call answers at once, does nothing and is not an error.
- Nothing calls the module yet, except its tests.
- The preview build that follows its merge is green.

## Acceptance and verification

- Swift tests with a false session: not supported, not activated yet, no watch, no app on it, not reachable, budget used, another watch, a failure of each way.
- The bytes that arrive are the bytes that were given, after the compression, for 1 KB, 30 KB and 60 KB.
- The generated project of the iPhone app builds on a hosted Mac, and the iPhone journeys pass.

## Product QA

QA: deferred-to-epic E01. Nothing uses it yet. J1, J3 and J5 exercise it.

## Likely work sites and reading

- `mobile/modules/schedule-widget/ios/` and its tests, for the shape of a module of ours
- [design.md](../../design.md#data-and-contracts), [D01](../../decisions/D01-the-iphone-prepares.md)

## Size and confidence drivers

Little code. The session of Apple has many states, and its delegate is called on a thread of its own.
