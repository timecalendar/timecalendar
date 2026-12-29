---
kind: design
status: approved
---

# TimeCalendar on Apple Watch: technical design

## Current context and constraints

- The iPhone app writes a summary of the coming classes in JSON for its widgets (`mobile/src/features/widgets`), and a Swift widget extension draws
  it (`mobile/modules/schedule-widget`). Every rule is already applied in it: visibility, hidden classes, names, colours, exams, tasks left.
  That summary is built by React hooks, so it is made only while the screens are mounted.
- React Native does not run on watchOS. What runs on the watch is Swift.
- The Xcode project is generated at each build. A new target is added by one of our plugins, never by hand.
- **The server does not look for changes by itself today.** `SYNC_CALENDARS_CRON` is empty in preprod and production: a change is found only when an app opens that calendar.
- **Nothing refreshes the iPhone app when a class moves,** for three more reasons:
  1. the server's message has an alert and no `content-available` (`server/src/modules/firebase/services/firebase.service.ts`), so iOS shows it and starts nothing;
  2. the handler for background messages is empty, and it is registered inside the root screen (`mobile/src/firebase/index.ts`, imported by `mobile/src/app/_layout.tsx`);
  3. since Expo SDK 58, React Native starts when a window connects (`ExpoAppSceneDelegate`), not when the app launches. An app that iOS starts in the background may
     have no window, so the handler may never exist, or get one while it stays in the background, and then the whole root screen runs.
- **A merge that changes the native side starts a store build for the test channel by itself** (`mobile-ota.yaml`). A watch target without its
  signing profiles would make every one of these builds fail.
- No agent has an iPhone or a watch. Simulators run on the hosted Mac machines of the CI.

## Target architecture

```text
server: a class moved ── alert + content-available ──▶ iPhone app, suspended or stopped by iOS
                                                          │ refreshes the timetable, applies the rules (TypeScript)
                                                          ├─▶ widget summary ─▶ iPhone widgets
                                                          └─▶ watch document ─▶ WatchConnectivity
                                                                                     │
                                           watch app: keeps the newest document in a shared folder, asks the face to redraw
                                                          ├─▶ list and details (SwiftUI)
                                                          └─▶ watch face and Smart Stack (WidgetKit)
```

| Part | Where | Does |
| --- | --- | --- |
| Watch document | `mobile/src/features/watch` | Chooses and shapes the events of 14 days, and publishes them ([D01](decisions/D01-the-iphone-prepares.md)) |
| Sender | `mobile/modules/watch-link` | An Expo module around `WCSession` on the iPhone. Knows nothing of timetables. In every build. It opens a session only when the build has the watch app, because opening one can crash inside Apple's framework |
| Rules of time | `mobile/watch/core` | A Swift package that needs only Foundation: reads the document, picks the class of the face, the days of the list, the moments when the face changes. Tested on Linux with `swift test` |
| Watch app | `mobile/watch/app` | Receives, stores, draws the list and the details |
| Watch face | `mobile/watch/widget` | One widget in the four shapes, and the Smart Stack |
| Plugin | `mobile/watch/app.plugin.js` | Adds both targets to the generated project ([D03](decisions/D03-our-own-plugin.md)) |
| Background refresh | `mobile/src/features/background-refresh` and a small native part | Refreshes the timetable while the screens wait for the student ([D02](decisions/D02-the-push-wakes-the-app.md)) |

`mobile/watch` is outside `mobile/modules` on purpose: a change of the watch app then leaves the builds without a watch as they are.
The iPhone widget and its summary keep their format. The two share the choice of events in TypeScript, not a file.

## Data and contracts

**The watch document, version 1.** UTF-8 JSON:

- `version`, `revision`, `locale`, `timeZone`, `through` (the last instant covered).
- `state`: `ready`, or `empty` when the iPhone has no calendar, or erased its data.
- `refreshedAt`: the oldest `lastUpdatedAt` among the visible calendars that have a class in this document, or the newest among the visible ones when none has. The server gives it, the iPhone already saves it for each calendar, and it only moves when the school's
  timetable was really read. The age shown on the watch is this one. Null with personal events only, which never get old.
  It changes only the sign of old data, never the order of two documents.
- `events`: every event with hours, shorter than 24 hours, that is not over and starts within 14 days, sorted by start: `uid`, `title`, `location`, `startsAt`,
  `endsAt`, `color`, `isExam`, `teachers`, `tasksLeft`.
- An event with broken hours (it ends before it starts) is sent as it is. The watch does not show it, and never says that this day is free.
- `allDay`: the other events, with their first day and the day after their last, as dates without an hour.

**One document, always whole.** There is no partial message, so nothing has to be merged, and a class that moved from Tuesday to Friday cannot stay in both. A usual
timetable of 14 days is 10 to 30 KB. The sender compresses it. Above 60 KB once compressed, about a thousand events, the last days go, and `through` says where it stops.

**Order.** `revision` is the clock of the iPhone in milliseconds, or the last revision plus one if that is larger, and it is saved. The watch keeps a document only if its revision is higher than
the one it has. "Delete my data" and a change of server send an `empty` document with a new revision, so an older one that arrives late cannot bring classes back.
The watch tells the iPhone which revision it holds, and the next revision of the iPhone is higher than that too. So an iPhone whose clock was once far ahead, and whose app was installed again, is heard at once.
A reader that meets a version it does not know keeps the document it has, and the app says to update it.

**When it is sent.** When its content changed, or `refreshedAt` moved by an hour or more; also when a watch is paired, changed, or gets the app. Always the same bytes, by:

1. `updateApplicationContext`, always. The system keeps only the last one, and delivers it when it can.
2. `sendMessage`, when the watch app is open and reachable. This is the ten seconds of P03.
3. `transferCurrentComplicationUserInfo`, when the face has our widget, the budget of the day is not used, and what the face shows in the coming 48 hours changed. This wakes the watch.
   Apple gives 50 a day, and promises no instant.

**On the watch,** the document is one file in the App Group `group.<bundle id>`, written whole then moved into place, by one writer. The face never sees half of it.
The file is readable after the first unlock that follows a restart. Before it, the face says that the watch is locked, not that the timetable is missing, and it is asked again after. Its widget is asked to redraw
only when the stored file changed. The background task of WatchConnectivity is ended only after the file is stored.

## The rules of time

One function of the Swift package answers "what does the face show at this instant", and one lists the instants when the answer changes. Both are tested by a table
of examples, which is also the table of moments of P01. All days are Gregorian days in the `timeZone` of the document, never 24 hours added.

An event is in progress in `[startsAt, endsAt)`: at the minute it ends, it is over. The face shows the first that exists:

1. **Just started:** the event in progress that began less than 10 minutes ago, and the one that began last if there are two. Also during the last class of the day.
2. **Next today:** the next event that starts today, even during another one.
3. **In progress:** the one that began last, with the hour it ends.
4. **Next day:** the first event of the next day that has one, with the day: "tomorrow", then the name of the day, then the name and the date from seven days on.
5. **Nothing left:** "no class until" the last day covered, while `through` is ahead. After `through`, or with no document: open TimeCalendar on the iPhone.

Several events that begin at the same minute are one choice: an exam first, then the one that ends first, then by identifier, so it never flickers. The rectangle adds how many others there are.
The small shapes show the hour and the number, with no room. A room that does not fit follows P01: `…` in the rectangle, the hour alone in the small shapes.

**Instants:** now, each start, each end, each start plus 10 minutes, each midnight of the zone, `refreshedAt` plus 72 hours, and `through`. Two neighbours that show the same are one. The face
gets the first 60, sorted, and asks again at half of them or after a day, whichever comes first. The stored file answers, so 14 days pass with the iPhone off.

## What each screen must respect

- **Dimmed screen:** the same content in fewer lit surfaces, hours that do not count seconds.
- **Coloured faces:** the system may repaint the widget in one colour. An exam, the number of others and the old data are shapes or words, never a colour alone.
- **The corner** puts its text in the curved label of the system. The rectangle keeps the hour and the room, and shortens the name first.
- **Smart Stack:** an importance that rises 30 minutes before a class. It is the first thing to be cut.
- **VoiceOver** reads one sentence for each card: name, room, hour, exam, others, old data. With the largest text, a card grows and the list scrolls.
- French and English, from the document. Colours of subjects are checked for contrast on black.

## Security and integrity

- The document contains what the screen of the iPhone shows. It goes only through the link between a paired iPhone and watch. No
  token of a calendar, no identifier of an account, nothing in the logs.
- Erasing the data of the phone and changing the server already go through a list of stores (`erase-phone.ts`, `participants.ts`). The watch is one more in both, and never makes them wait or fail.
- Names and rooms are marked private, so that a locked watch hides them as the student chose.
- The watch only reads. No message goes from the watch to the timetable.

## Failure handling and observability

| What fails | What the student sees |
| --- | --- |
| iOS does not start the stopped app | The old class until the next refresh. The notification itself reaches the wrist. For one change it gives the new room, for several only their number |
| The student closed the app by hand, or turned Background App Refresh off | Same: iOS starts nothing until they open it. This limit is written in the help |
| The refresh fails or passes its deadline | The last good timetable stays, on both devices |
| No news from the school for three days | The app of the watch says since when, and every shape of the face shows a small sign beside the hour |
| The budget of fast updates is used | The document still arrives, later |
| The watch app is not installed, or there is no watch | Nothing is sent |

The app counts nothing new. A failure to send or to refresh in the background goes to the existing error reports, once per kind and per start, without content.

**The recorder of the trial.** In test builds only, the iPhone and the watch write the time of each step: message received, JavaScript started, classes saved, document sent, document stored, face prepared, with the
revision. The hidden developer page of the iPhone shows them and exports them. The owner wears the watch and types nothing.

## Load on the server

Each change of a timetable starts the phones of a group in the same minutes. They ask with `background: true` ([D02](decisions/D02-the-push-wakes-the-app.md)), so the server reads its own stored answer, asks no school, and does not
count the student as active. The setting that adds `content-available` is the way to stop it at once.
The gate that holds the screens closes only after such a message, so the same setting stops it.

## Rollout and rollback

- **One switch.** `mobile/watch/channels.json` says for each channel if the watch app is in the build: `preview: false, production: false`. `app.config.ts` reads it with `OTA_CHANNEL`, which releases,
  automatic and manual updates, the search for a new native version and the rollback already set. So none of them can disagree. `WATCH_APP=1` turns it on for a build of the CI, and a store channel refuses it.
- **Off,** the generated project has no watch target and needs no new signing. A test proves it. The sender is there and silent. `app.config.ts` lists the plugin only when on, because Expo hashes every plugin file it loads, for both platforms.
- **On,** the configuration of the iPhone app carries a hash of `mobile/watch`, as it does for the shape of the stored data (`readStoredData` in `app.config.ts`). Expo hashes the whole configuration for both platforms, so it is a part of the native version of iOS and of Android. An update over the air never reaches a build with another watch app, and each change of the watch app needs a new build of both. A test compares the native versions on and off,
  and after a change of a Swift file. Another test fails if `channels.json` and the `extensions` of `mobile-release.config.json` disagree.
- **The order:** everything merges with the switch off. It covers only the watch targets: the sender and the native start are in every iPhone build. Neither merges between the first production candidate of 4.0.0 and the end of its rollout. Preview is turned on by one pull request when the signing exists. Production is turned on by another after the trial. Each goes back by its revert.
- **The background refresh.** The iPhone tells the server that it can refresh (`refreshesInBackground` on its subscription, false when absent). The server adds `content-available` only for those, so the old Flutter app and
  older versions receive exactly what they receive today. A setting of the server, off by default, turns it on and off for everyone, with no release.
- **The scheduled refresh of the server** is turned on in preprod before the trial. In production it is turned on, once its first wave is sized, before the watch app is in the stores. If it stays off, so does the watch app.

## Verification strategy

- **Rules of time:** `swift test` on Linux, on each push that touches the package. The same JSON files feed the TypeScript tests, so both sides read one contract. They include both changes of hour, midnight, events that overlap,
  begin together, last five minutes or 24 hours, and a late old document.
- **Document:** Jest, from the same events as the widget summary, with hidden, renamed, coloured, exam and personal cases.
- **Generated project:** Jest on the project of SDK 58, then a real archive on a hosted Mac, without signing. It checks after the installation of the pods and after `agvtool`: where the watch app and its widget are, their
  identifiers, versions, entitlements, and that no React code is in them.
- **The checks of today:** the script that reads the generated project (`assert-ios-device-contract.mjs`) takes the first app it finds, so it learns to skip the one of the watch. The simulator build of `ci-mobile-e2e.yml` chooses a destination.
- **Signed file:** the first preview build with the switch on, as soon as the signing exists. The release workflow builds only commits of `main` for a store channel, so there is no earlier proof. A script reads the profiles and entitlements of the four parts in the file that this run keeps.
- **Screens:** the CI starts the watch app in the simulator with a fixed document and a fixed hour, and keeps pictures of each state, in the smallest and the largest size,
  French and English, normal and largest text.
- **The link:** the sender and the receiver are each tested against a false session. A paired iPhone and watch in the simulator is tried once. If the hosted Mac is not reliable for it, the ten seconds of P03 are measured in the trial.
- **The start in the background:** first in the simulator with `simctl push`, for an app that is suspended and for one that was stopped. What the simulator cannot do is written down, not assumed.
- **Real devices, by the owner, before a store release:** the ten changes of P03 (app suspended, and stopped by iOS), the app closed by hand measured apart, the restart with the iPhone off, a day of classes. The simulator proves none of these.

## Decision index

- D01: The iPhone prepares, the watch draws ([D01](decisions/D01-the-iphone-prepares.md))
- D02: The server's message wakes the iPhone app ([D02](decisions/D02-the-push-wakes-the-app.md))
- D03: Our own plugin adds the watch app ([D03](decisions/D03-our-own-plugin.md))

## Open risks

- **iOS may wake the app too rarely.** Only the owner's devices can tell. If P03 fails, the watch app stays off in the stores, as the product says.
- **The start without a window** is not documented by Expo, and must keep the updates over the air. It is the first ticket, so a surprise costs one ticket. If it cannot work, only a suspended app refreshes, and the trial measures how often that is enough. iOS may also connect a window by itself. Both cases are played on a hosted Mac, and the trial decides if the native start stays.
- **Two parts in Swift with little experience in this repository.** The package of rules is kept apart so that most of it is tested without a Mac.

## Approval

- Design: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `f9a5567d1506`
- Design, amendment (server setting off by default, the version of Android changes too, the first signed file is a preview build): approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-roadmap-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `89ad370562a3`
