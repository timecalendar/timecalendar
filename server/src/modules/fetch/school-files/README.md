# What we read from the files of schools

A task, an exam mark or a hidden class keeps a copy of its class: **id, title,
start, end and place**, as this server read them. The apps use the copy to find
the class again. When we read one of these values in another way, students can
lose their edits, even if the new way is better
([decision D06](../../../../../docs/projects/cloud-sync/decisions/D06-class-identity.md)).

Each `.ics` file here has the shape of one system, and its `.expected.json` holds
the classes we read from it. The data is invented. `school-files.test.ts` reads
the files with the same rules as a real calendar and lists the classes that
changed.

| File                     | System        | What it covers                                                                                    |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------- |
| `ade-esiee`              | ADE           | Title cleaned (`TPs`), rooms sorted                                                               |
| `ade-angers`             | ADE           | Title taken from the description, a class without id                                              |
| `hyperplanning-le-havre` | Hyperplanning | Week in the id, teacher and groups in the title, a cancelled class                                |
| `celcat`                 | CELCAT        | Week in the id, random ids, one id twice                                                          |
| `generic`                | Any other     | Classes without id, a whole day, a length instead of an end, a repeated class, local and UTC time |

A class without id gets one from its title and start, **before** the title is
cleaned. So a change of the parser, or of the order of the steps, also changes
ids. A random id is kept as it is.

## The test fails

**You did not want to change these values.** Correct the code.

**You did.** Then the change comes with a plan for the copies that exist already,
on phones and in accounts. The apps follow a class when its title and start stay
the same, or when its id stays the same with either the title or the start. A new
place or a new end loses nothing by itself.

| What changes                       | What a student loses                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| Only the id, the place or the end  | Usually nothing. Two classes with one title and start can be confused           |
| Only the title                     | The settings of the subject (color, name), and every edit when the id is random |
| Only the start                     | Every edit when the id is random                                                |
| The id, and the title or the start | Every edit                                                                      |

Versions of the apps from before these copies (T09 and T10) follow the id only.
For them, a new id loses every edit.

Choose one of the two, and write the choice in the pull request:

1. **Accept both forms for a time.** The new value is served, and the apps
   compare a copy with the old form too. The old form must be computable from the
   new one. Use it when old copies can still arrive: a phone that was off for
   weeks, or a version of the app that is not updated. Say until when.
2. **Convert the stored copies.** Each app rewrites its copies at the first start
   of a new version, and the server rewrites those of the accounts. Use it when
   the old form cannot be computed later. Installed apps that are not updated
   lose their edits, so the server must keep the old form for them until then.

The key of a stored mark is made from the id, the title and the start of its copy,
and never changes afterwards: convert the copy, not the key.

Then write the new classes, and read the difference:

```sh
cd server
UPDATE_SCHOOL_FILES=1 npx jest --runInBand src/modules/fetch/school-files/school-files.test.ts
git diff src/modules/fetch/school-files
```

## Add a file

The repository is public. Never commit the calendar of a real person. Copy the
shape of the file and invent everything else: people, groups, rooms, numbers, and
the ids too. In ADE an id holds the name of the project and the number of the
activity (`ADE60` and then hexadecimal text), and in Hyperplanning it can hold the
name of a teacher or a group. Keep the line ends (CRLF) and the cut long lines.
