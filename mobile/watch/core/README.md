# The rules of time

What the watch shows at an instant, from the [document](../contract/README.md) of the iPhone.
A Swift package with Foundation only, and no view. The rules come from
[P01 and P02](../../../docs/projects/apple-watch/product.md) and
[The rules of time](../../../docs/projects/apple-watch/design.md#the-rules-of-time).

| Call                                    | Answer                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `Arrival(data, stored: revision)`       | What to do with a message. Only `.keep` replaces the stored file             |
| `Reading(data)`                         | The stored file: a document, a newer version, or unreadable                  |
| `Face(at: now, document)`               | What the face shows, and if the data is old                                  |
| `FaceText(face, words)`                 | The same in words: hour, name, room, others, message, sentence for VoiceOver |
| `FaceTimeline(from: now, document)`     | The first 60 changes of the face, and when to ask again                      |
| `Agenda(at: now, document)`             | The days of the app, with their events and free periods                      |
| `WatchWords(document, uses12HourClock)` | Hours, days and sentences in the language and the zone of the document       |

`document` is null when the watch has received nothing.

What the app and the widget share beside the rules:

| Call                                 | Answer                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| `Agenda.lines(isLargestText:)`       | The lines of the app, one by one, with the next class marked once              |
| `Notice(holding, agenda, at, words)` | What is wrong with the data, in a few words and in full. Null when nothing is  |
| `DocumentFile.shared?.content`       | The stored file: nothing, locked, a document, a newer version, broken, unread  |
| `DocumentKeeper(file)`               | The only writer of that file. Only the watch app has one                       |
| `StepLog.app`, `StepLog.widget`      | The recorder of the trial. In a store build it records nothing                 |
| `ClassColor(event.color)`            | `mark` and `card`: the colour as it can be seen on black, and behind its words |
| `RGB.exam`, `.secondary`, `.warning` | The other colours. `Color(_:)` takes any of them                               |
| `WatchWords.watchUses12HourClock`    | The setting of the watch, for `WatchWords`                                     |
| `FaceCards(from: now, file, words)`  | All the entries of the widget, from the stored file, and when to ask again     |
| `FaceLink`                           | What a press on the widget opens in the app: a class, or the list              |

- **`shared` is null** in a build without the App Group, as in a simulator without signing. The
  app then shows what it receives, and stores nothing.
- **A document that cannot be written is not lost.** The keeper shows it and tries again on each
  occasion. `kept` stays the revision of the file.
- **Nothing is written before the file was read.** It can be locked, or the disk can give an error.
  What arrives then waits, and the app does not show it: the file could be newer, or could say that
  the timetable was erased. A file of a newer version counts too, with its revision. While the
  disk gives an error (`hasReadFailed`), the app tries again each minute.
- **A damaged file is worth nothing**, and its revision too: the next document replaces it.
- **"Update the app" stays** until a document that is newer than the unknown one.
- **Few lines above the next class.** When it is today, two classes in progress at most, and one
  with the largest text, where the free time and the name of the day leave their place too. When it
  is on another day, all of them, as they are not classes of that day. The day that the `Notice`
  names has no line of its own.
- **The last entry stays** until the system asks again, and the system can be late. When there are
  more than 60 entries, `FaceCards` gives 59, then "Ouvrez TimeCalendar" at the first change that it
  left out. A class of the past is never shown as the next one.
- **Every rule counts from the minute.** An event that begins at 08:00:30 begins at 08:00 on the
  face, in the list and in the timeline. The end keeps its seconds.
- **A day can be not certain.** An event with wrong hours is left out, but its day must not look
  free: `Agenda` lists that day, also when nothing else is in it, with `AgendaRow.notCertain` as its
  last line. The app writes `WatchWords.openPhone` there.
- **No date comes from the system.** `WatchWords` writes them as the Home screen of the iPhone does:
  in English, the system writes "Dec 1" and "8:00 AM" where the app writes "1 Dec" and "08:00". In
  French, both write the same.
- **`Int` has 32 bits on many watches.** Milliseconds need `Int64`.
- **A new case** is a moment in `../contract/examples/`, written by hand from the product, never
  copied from the answer of the code.

```sh
swift test                                                                     # with Swift 6
docker run --rm -v "$PWD/..:/w" -w /w/core swift:6.2-noble swift test          # without
```

`ci-watch-core.yml` runs them.
