---
kind: ticket
id: T01
epic: E01
status: planned
traces-to: [P03, D02]
depends-on: []
size: L
confidence: low
---

# T01: A message starts the app without a window

## Outcome

When iOS starts the stopped iPhone app for a message, our JavaScript runs, although no window exists. This is the weakest part of the design, so it is tried first.

## Scope

- The background handler is registered in the entry file of the app, before the router, and no longer in the root screen.
- A small native part, which acts only when a message arrives in the background and no React host exists. It starts expo-updates, waits for the bundle it chooses, then starts the host without a surface. A normal launch never runs it.
- A window that connects before, during or after this start gets its screen, in the same JavaScript.
- The recorder: in test builds only, the time of each step of the background work, kept across restarts, with a list and an export on the hidden developer page.
- The handler of this ticket only writes a step in the recorder. The refresh is T03.

## Definition of done

- A message with `content-available` runs the handler in a release build in both states: app suspended, and app stopped by the system.
- Opening the app before, during and after this start shows the usual first screen, once. It never stays on the splash screen, and the app never starts twice.
- What the simulator cannot show is written in the pull request and in `docs/projects/apple-watch/research/`, with what the trial must measure.
- If it cannot work, the native part is removed and the proof is written in the pull request. Only a suspended app refreshes then, as [D02](../../decisions/D02-the-push-wakes-the-app.md) says, and T03 goes on.

## Acceptance and verification

- On a hosted Mac, with a release build and `simctl push`: app suspended; app stopped as the system does it; app closed by hand, as a control; then the app is opened in each case.
- The same with an update over the air already downloaded: the code of the update runs, not the one of the build. The build of the journeys has updates off, so they are turned on in the generated project of this run only, with a local update server and a certificate made for the test. The shared preview channel is never used for it.
- After a start by a message, a press on a widget and one on a notification open the right screen.
- The journeys of the phone that start the app cold, by a link and by a notification, still pass.
- Android: messages and starts are as before.

## Product QA

QA: deferred-to-epic E01. Nothing a student can see. J1 and J6 exercise it.

## Likely work sites and reading

- `mobile/src/firebase/index.ts`, `mobile/src/app/_layout.tsx`, `mobile/package.json` (`main`), `mobile/plugins/`
- `ExpoAppSceneDelegate.swift` and `AppDelegate.swift` of Expo SDK 58, `RNFBMessaging+AppDelegate.m`
- [D02](../../decisions/D02-the-push-wakes-the-app.md)

## Size and confidence drivers

Little code, much uncertainty: Expo does not document this start, and the simulator may not copy the system faithfully.
