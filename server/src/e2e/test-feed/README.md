# Test feed

An invented school file with a version that you choose. Use it to see what the
apps do when a school changes its timetable.

It exists only when `NODE_ENV` is `test` or `development`. `pnpm worker up` sets
it. The older `/__e2e/ical/import.ics` is another file, for the nightly phone
journeys: leave it as it is.

## Use it

Take a feed name of your own (`a-z`, `0-9` and `-`), so that you do not disturb
another tester. `$API` is the backend address that `pnpm worker up` prints.

1. Import this address once, in the web or phone app. The server fetches it, so
   use the server's own `127.0.0.1` address and port, even from an emulator.

   ```text
   $API/__e2e/ical/feeds/alice.ics
   ```

2. Choose a version. The answer says how many calendars import this feed.

   ```sh
   curl -X PUT $API/__e2e/ical/feeds/alice/version/renumbered
   ```

3. Refresh in the app. Choosing a version lifts the 30-minute wait between two
   fetches of a calendar, so the next refresh sees it.

## Versions

Each version differs from `first` by one thing.

| Version      | What the school did                                                         |
| ------------ | --------------------------------------------------------------------------- |
| `first`      | The timetable as first published                                            |
| `renumbered` | Same classes, every id changed. Half take the id of another class           |
| `moved`      | "Physique TD" of next week starts five hours later                          |
| `renamed`    | The same class is called "Travaux dirigés de physique"                      |
| `cancelled`  | The same class is gone                                                      |
| `back`       | The same class is there, with an id never seen. Choose it after `cancelled` |

`moved`, `renamed` and `cancelled` keep the ids already served, so they work
after `first` and after `renumbered`. Choose `first` or `renumbered` between two
of them to see one change at a time.

## Content

Six classes a week, from last week to four weeks ahead. They include a lecture
repeated each week, two "Anglais TD" at the same time in two rooms, and an exam.

- The dates follow the current week. On Monday at 00:00 UTC the oldest week
  leaves and a new one enters, which the app reports as new classes. The version
  then changes the class of the new "next week".
- The server keeps 100 choices. One more, and the feed whose choice is the
  oldest goes back to `first`.
- The choice is kept in memory. After a server restart every feed is back to
  `first`, also when the server restarts because you edited its code.
