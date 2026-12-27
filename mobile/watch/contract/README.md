# The document that the iPhone sends to the watch

UTF-8 JSON, always whole. The iPhone applies every rule of the app (hidden classes, names, colours,
exams, tasks). The watch applies only the rules of time.

- Its shape in TypeScript: [`document.ts`](../../src/features/watch/data/document.ts)
- Its reader in Swift: [`WatchDocument.swift`](../core/Sources/WatchCore/WatchDocument.swift)

```json
{
  "version": 1,
  "revision": 1797000000000,
  "locale": "fr",
  "timeZone": "Europe/Paris",
  "state": "ready",
  "through": "2026-12-28T00:00:00+01:00",
  "refreshedAt": "2026-12-14T06:30:00+01:00",
  "events": [
    {
      "uid": "algo",
      "title": "Algorithmique",
      "location": "B204",
      "startsAt": "2026-12-14T08:00:00+01:00",
      "endsAt": "2026-12-14T10:00:00+01:00",
      "color": "#3F51B5",
      "isExam": false,
      "teachers": ["Mme Exemple"],
      "tasksLeft": 2
    }
  ],
  "allDay": [
    {
      "uid": "vacances",
      "title": "Vacances",
      "location": null,
      "firstDay": "2026-12-19",
      "dayAfterLast": "2026-12-29",
      "color": "#607D8B",
      "isExam": false,
      "teachers": [],
      "tasksLeft": 0
    }
  ]
}
```

- **Every field is always there.** `title`, `location` and `refreshedAt` can be null. A missing
  field refuses the whole document: without `refreshedAt`, old data would look fresh.
- **Instants** are ISO 8601, with an offset or `Z`, with or without milliseconds. `toISOString()`
  is fine. **Days** have no hour and no zone. A date that does not exist, or text after a date,
  refuses the whole document.
- **`revision`** is the clock of the iPhone in milliseconds, or the last one plus one if that is
  larger. The watch keeps a document only if its revision is higher than the one it has, with no
  exception: a late copy never brings classes back.
- **A revision of the future** is repaired by the iPhone, never by the watch. It is left by an iPhone
  whose date was once wrong and whose app was then installed again.
  - The watch (`../app/Phone/`): in every build, the context that it sends back holds
    `kept`, the revision of the stored document, also after it refused one. The steps of the
    recorder, which only test builds send, are something else. The key is absent when nothing is
    stored. For a damaged file, it is one less than the revision of the file. It needs `Int64`.
  - The iPhone (T06): it reads it as `keptRevision` in `getWatchState()`. Its next revision is the
    largest of its clock, its own last one plus one, and `keptRevision` plus one. When
    `keptRevision` is higher than its own last one, it sends again.
- **`through`** is the first instant that is not covered, and must be a midnight of `timeZone`. "No
  class" is said only for whole days: with an end at 15:00, the watch does not count that day.
- **`refreshedAt`** makes the sign of old data appear 72 hours later. It never orders two documents.
- **`events`** have hours, last less than 24 hours, and begin before `through`, except the wrong
  ones below. The ones of 24 hours or more go to `allDay`, and never reach the watch face. An event
  that ends when it begins, such as a deadline or an oral, is a normal one: it is next until its
  hour, and never in progress.
- **An event with wrong hours** ends before it begins. An `allDay` event is wrong when
  `dayAfterLast` is not after `firstDay`. The iPhone does not hide it: it sends it as it is, until
  both of its days are over. One of the two before `through` is enough: an exam that begins a year
  late by mistake and ends today is sent. The watch leaves it out, and says neither that these days
  are free nor that they have a free period. It does the same if an event of 24 hours or more is in
  `events`.
- **`empty`** has no event. Its other fields are still there: put the instant of the sending in
  `through`.
- **`version`** is exactly 1. With a higher one, the watch keeps what it has and asks for an update
  of its app. A lower one is unreadable. `revision` stays a number at the same place in every
  version: a watch that went back to an older app reads it alone in its stored file.
- **A new version** needs a new reader on the watch first. A field that is added without a new
  version is ignored by the readers of today.

## The steps, in test builds

The answer of the watch also holds the steps that it recorded, 200 at most for the app and 200 for
its widget, in the order of time:

```json
[{ "name": "document stored", "at": 1797231605123, "revision": 1797000000000 }]
```

`at` is in milliseconds since 1970. `revision` is there when the step is about a document. The
watch records them when `RecordsBackgroundSteps` is true in its `Info.plist`: `app.plugin.js`
writes it from `backendEnvironmentCapability`, the same rule as the iPhone.

## The examples

Each file of `examples/` is a document, with what the watch must say:

- `face`: at this moment, the rule that decides, the rectangle, and what the small shapes know
- `changes`: every instant when the face changes, after `changesFrom`
- `list`: the days and lines of the app

The tests of `../core` play them. `contract.test.ts` checks that the iPhone could have sent them. To
draw one, take its `document` (`jq .document`) and one of its moments.
