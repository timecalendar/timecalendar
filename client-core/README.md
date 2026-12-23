# @timecalendar/client-core

The rules the website and the phone app share, so both give the same answer.
Consumed as TypeScript source (`workspace:*`, no build step).

| Import                               | What it holds                                                   |
| ------------------------------------ | --------------------------------------------------------------- |
| `@timecalendar/client-core/subjects` | The key that identifies a subject, text and colour cleaning     |
| `@timecalendar/client-core/exams`    | Exam detection, and the student's own exam marks                |
| `@timecalendar/client-core/limits`   | Longest texts, the calendar name being the same as the server's |

`web/` uses it. `mobile/` still has its own copy of these rules, and does not
depend on the package yet.

- The source is plain TypeScript: no React, storage, schema library, DOM,
  network, or regular expression with Unicode classes. `test/purity.test.ts`
  keeps it that way.
- `examples/rules.json` is the table of examples. It runs on the package, on the
  website (`web/src/modules/calendar/business/sharedRules.test.ts`) and on the
  phone's files (`test/phone.test.ts`). Change a rule in both copies at once,
  and add its example.
- Students' saved customizations are stored under the subject key: a change to
  `normalizeSubjectKey` loses them. Compute it once, from a raw title, and use a
  stored key as it is: the key of a key can be the key of another subject. The
  `SubjectKey` type tells the two apart.
