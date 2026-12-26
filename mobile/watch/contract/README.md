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
  is fine. **Days** have no hour and no zone.
- **`revision`** is the clock of the iPhone in milliseconds, or the last one plus one if that is
  larger. The watch ignores a document that is not higher than the one it has.
- **`through`** is the first instant that is not covered, and must be a midnight of `timeZone`. "No
  class" is said only for whole days: with an end at 15:00, the watch does not count that day.
- **`refreshedAt`** makes the sign of old data appear 72 hours later. It never orders two documents.
- **`events`** have hours, last less than 24 hours, and begin before `through`. The others go to
  `allDay`, and never reach the watch face. The watch does not check it.
- **`empty`** has no event. Its other fields are still there: put the instant of the sending in
  `through`.
- **A new version** needs a new reader on the watch first. A field that is added without a new
  version is ignored by the readers of today.

## The examples

Each file of `examples/` is a document, with what the watch must say:

- `face`: at this moment, the rule that decides, the rectangle, and what the small shapes know
- `changes`: every instant when the face changes, after `changesFrom`
- `list`: the days and lines of the app

The tests of `../core` play them. `contract.test.ts` checks that the iPhone could have sent them. To
draw one, take its `document` (`jq .document`) and one of its moments.
