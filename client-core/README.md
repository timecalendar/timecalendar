# @timecalendar/client-core

The rules the website and the phone app share, so both give the same answer.
Consumed as TypeScript source (`workspace:*`, no build step).

| Import                               | What it holds                                                    |
| ------------------------------------ | ---------------------------------------------------------------- |
| `@timecalendar/client-core/classes`  | Finding a class again after the school changed it, and its marks |
| `@timecalendar/client-core/subjects` | The key that identifies a subject, text and colour cleaning      |
| `@timecalendar/client-core/exams`    | Exam detection, and the student's own exam marks                 |
| `@timecalendar/client-core/limits`   | Longest texts, the calendar name being the same as the server's  |

`web/` uses it. `mobile/` still has its own copy of these rules, and does not
depend on the package yet.

- The source is plain TypeScript: no React, storage, schema library, DOM,
  network, or regular expression with Unicode classes. `test/purity.test.ts`
  keeps it that way.
- `examples/rules.json` is the table of examples. It runs on the package, on the
  website (`web/src/modules/calendar/business/sharedRules.test.ts`) and on the
  phone's files (`test/phone.test.ts`). `examples/classes.json` runs on the
  package and on the website (`sharedClasses.test.ts`). Change a rule in both copies at once,
  and add its example.
- Students' saved customizations are stored under the subject key: a change to
  `normalizeSubjectKey` loses them. Compute it once, from a raw title, and use a
  stored key as it is: the key of a key can be the key of another subject. The
  `SubjectKey` type tells the two apart.

## Finding a class again

Schools change the ids of their classes. So an edit on a class (hidden, exam,
task) stores a copy of that class, and `findClass` says which class of today's
timetable it is, or that it cannot be found.

```ts
import {
  copyClass,
  findClass,
  getClassMarkKey,
  indexTimetable,
  matchClassMarks,
} from "@timecalendar/client-core/classes"

// Once per refresh, with every class of every calendar, and the student's own
// list of calendars.
const timetable = indexTimetable(events, savedCalendars)

// A task: store the copy, then look for its class at each display.
const owner = copyClass(event, timetable)
const match = findClass(owner, timetable) // { rule, events } or null

// Marks: read them all at once.
const { marksOf, notFound } = matchClassMarks(records, timetable)
const isHidden = marksOf(event)?.hidden === true

// Change a mark in every record of the class, or create the first one.
const keys = marksOf(event)?.records.map(({ key }) => key)
const newRecord = {
  key: getClassMarkKey(event),
  class: copyClass(event, timetable),
  hidden: true,
}
```

The rules, the closest first:

1. same id, title and start;
2. same title and start, and the only one in the same place;
3. same title and start, the only one, and it had no twin (a class with its title
   and start) when it was copied. Several of them: not found;
4. same id, with the same title or the same start, moved by 120 days or less.

- Give the school's own title, whole, and never the name the student chose. Give
  the classes of the calendars the student switched off too: a class that is only
  out of sight is not lost.
- `savedCalendars` is the list the student manages, whole: also the calendars that
  are empty, switched off, still loading or that failed to refresh. Never build it
  from the classes, nor from the answers of the server. A calendar missing from it
  counts as removed, and an edit on one of its classes may then go to a class of
  another calendar. While a calendar loads, its edits are
  only not found: store nothing because of that.
- A start is an ISO instant with its offset. `copyClass` and `getClassMarkKey`
  return null for a class without a usable id or start: it cannot be marked.
- Never rewrite a copy after a match, and keep an edit whose class is not found:
  a cancelled class that returns finds its edits again.
- Two events with the same id, title and start are one class, even in two
  calendars: `events` holds both, and they share their marks. Two different
  classes with one id each keep their own.
- After rule 1, only the calendar of the copy is searched while the student has it,
  and every calendar once it is removed. An id such as "1" means nothing in
  another calendar.
- When several records match one class, each field comes from the closest rule
  that carries it, then from the smallest key. An absent field was never set, a
  null one was cleared and counts.
- The key of a record is the SHA-256, in lower-case hexadecimal, of four lines
  joined by a line break: the word `class`, the trimmed id, the title key, and the
  start in UTC to the second. `getIdOnlyMarkKey` makes the key of a mark saved
  before copies existed, whose class is no longer known: the word `id`, then the
  trimmed id. `examples/classes.json` freezes both: another key for the same class
  would rename records in every account.
- Half an emoji in an id, a title or a place is read as U+FFFD everywhere: in the
  timetable, in the copy and in the key.
- Known limits, kept in the examples: two classes of one course that swap their
  times keep the edit on the date, and a twin in the same room, or without room
  like the marked class, takes the edit when that class moves or is cancelled.
- SHA-256 is written in the package: WebCrypto only answers with a promise, on
  secure pages, and the phone's engine does not have it. The tests compare it
  with Node's.

`pnpm run replay` follows classes through the public histories of real timetables
listed in `test/tools/histories.ts`, and fails when a result is worse than the
research. It fetches them into a temporary folder and deletes them: they name
teachers, never commit them. `pnpm run speed` measures 500 marks on 5,000 classes.
