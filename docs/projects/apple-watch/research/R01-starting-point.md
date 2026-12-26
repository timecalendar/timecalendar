# R01: what exists, and what the watch allows

Read on 2026-12-26, on `main` at `2a572b732`.

## In our code

- The iPhone already has a widget extension in Swift: `mobile/modules/schedule-widget`. It is added to the generated Xcode
  project by our own plugin, and signed by the release tool through the `extensions` list of `mobile/mobile-release.config.json`.
- The app writes a small summary in JSON (`mobile/src/features/widgets/data/snapshot.ts`). Hidden classes, renamed subjects,
  colours, exams, personal events and the number of tasks left are already applied. The widget only handles time.
- That summary stops at 16 events and 7 days, and leaves out all-day events. A student with 25 classes a week sees less than a week. The watch needs more.
- It lives in storage shared by the app and its widget on the iPhone. A watch cannot read it: the content must be sent.
- **A notification of a change does not refresh the timetable.** The handler for messages in the background does nothing
  (`mobile/src/firebase/index.ts:249`), and the app has no background task. The timetable is refreshed when the student opens the app or comes back to it after 15 minutes.
  So the iPhone widgets can show the old room after the notification.
  The server does not ask iOS to wake the app either: its message has no `content-available` (`server/src/modules/firebase/services/firebase.service.ts:39`).
  A repair changes both. The notification can also be off, hourly or daily, and covers 7 days ahead by default.
- `client-core` holds the rules in TypeScript. watchOS has no JavaScript engine built in for apps, so a watch that fetched the timetable
  from our server would need a second copy of these rules in Swift.

## What Apple says

- People often use a watch app's face elements and notifications more than the app itself
  ([Designing for watchOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-watchos)).
- The iPhone can send content that replaces the previous one, when the system finds a good moment
  ([updateApplicationContext](https://developer.apple.com/documentation/watchconnectivity/wcsession/updateapplicationcontext(_:))).
  It can also update the watch face at once, 50 times a day
  ([Transferring data](https://developer.apple.com/documentation/watchconnectivity/transferring-data-with-watch-connectivity)).
- The simulator does not support the update of the watch face, so this needs a real iPhone and a real watch
  ([transferCurrentComplicationUserInfo](https://developer.apple.com/documentation/watchconnectivity/wcsession/transfercurrentcomplicationuserinfo(_:))).
- Apple advises against the iPhone as the only source of data, because the two can be apart for a long time
  ([Keeping content up to date](https://developer.apple.com/documentation/watchos-apps/keeping-your-watchos-app-s-content-up-to-date)).
  A timetable suffers less, since 14 days can be sent ahead. The design must still answer this.
- Live Activities of the iPhone appear on the watch without a watch app
  ([What's new in watchOS 11](https://developer.apple.com/videos/play/wwdc2024/10205/)).
- Xcode 27 builds for watchOS 9 to 27, and can test from watchOS 10
  ([Xcode support](https://developer.apple.com/support/xcode/)).

## What Google Calendar does on the watch

- One list of cards for the next seven days, with no grid. Events that are over leave the list. A press opens the name, the place and the
  description. Reading only: nothing is added, changed or ticked. The watch face has the next event, in a circle, a corner or a rectangle
  ([iDrop News, June 2025](https://www.idropnews.com/news/google-calendar-comes-to-the-apple-watch/250475/)).
- On the owner's 41 mm watch, a card gives the time in colour, then the name in white. A birthday and two all-day events take
  most of the first screen.

## Students and watches

- 24% of people in France used a watch or band that connects in 2024, against 30% in Europe. Eurostat, quoted in the
  [Baromètre du numérique 2026](https://www.arcep.fr/uploads/tx_gspublication/barometre-du-numerique-edition-2026_RAPPORT.pdf), page 44 of the file. No figure by age or
  by brand was found.
- One timetable app in French names the Apple Watch on its store page, with an app and a widget:
  [Emploi du Temps et Agenda](https://apps.apple.com/fr/app/emploi-du-temps-et-agenda/id1278473923), 1,919 ratings, 4.6 on average. Students type their timetable in it, or take it from
  Apple Calendar. The store pages of two apps tied to school systems, as found by a search, do not mention the watch.

## Support messages

About 2,650 messages from about 2,350 people, September 2022 to December 2026, read on 2026-12-24 for another purpose. A widget was
asked for by about 37 people. Watches were not counted.
