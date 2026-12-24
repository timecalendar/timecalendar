---
kind: decision
id: D06
status: approved
traces-to: [P01, P02, P07, P08]
---

# D06: Every edit on a class carries a copy of that class, and each device finds it again

## Context and evidence

Hidden classes, exam marks and tasks point to a class by the id in the school's file. Schools change
those ids.

- On 98,094 saved versions of real Hyperplanning files, following the id alone lost 2,026 of 62,821
  edits whose class was still there. Looking at the content first lost 58
  ([X02](../research/X02-event-identity.md), section 4.3).
- One CELCAT group had its classes recreated with new ids eight times in four months.
- An id can later name another class. Following it blindly attaches an exam to the wrong one.
- Today a task whose class disappears stays in the database and is shown nowhere.
- Exam marks and hidden classes are stored as one block of text on the phone, so two devices cannot
  merge them.

## Choice

**Each edit stores a copy of its class:** id, raw title, title key, start, end, place, a hint of the
calendar, and whether another class had the same title and start at that moment (`hadTwin`). The copy
is one field, so it can never be half from one device and half from another.

**One shared function finds the class when the timetable is displayed.** It never rewrites the edit.

1. Same id, title and start.
2. Same title and start, and exactly one of them in the same place.
3. Same title and start, only one candidate, and there was no twin.
4. Same id, and the title or the start still agrees, and the start moved by 120 days or less.
5. Otherwise the class is **not found**. No guess.

When several marks match one class, each field is taken from the closer rule that carries it, then from the smaller
key, on every device. **Changing or removing a mark applies to every record that matches the class,** so a dismissed
exam never returns from an older record.

**When the class is not found:**

| Edit | What the student sees |
| --- | --- |
| Hidden class | Nothing is hidden. Showing one class too many is safe |
| Exam mark | Listed with its old name and date until that date has passed |
| Task | Always listed under "Tâches sans cours", and can be attached to another class |

The edit is kept: a cancelled class that returns finds its edits again.

**Stored shape.** Marks on one class are one record with the fields `class`, `hidden` and `exam`. Its key is a
fingerprint of the class at that moment: SHA-256 of its trimmed id, title key and start. The title key is the one the
phone uses today for subjects, for every
use of a title. The start is in UTC, to the second. These functions, and the way the three parts are joined, are frozen
by a table of examples: changing one would rename records in every account. A mark from before, whose class is no
longer known, keeps a key made from its id alone. Two devices that mark the
same class write the same record. Two classes that happen to share an id, in two calendars or after the school used
an id again, never share a record. The copy in `class` is written once. When a record already matches a class, a new
mark on that class goes into it. Marks on every class with one name are fields of the **subject** record, keyed by
the title key.

The exact text, written by T08 and frozen since. Both keys are the SHA-256 of a UTF-8 text, as 64 lower-case hexadecimal
digits. The parts are joined by one line feed, with none at the end.

| Key | Text |
| --- | --- |
| Mark on a class | `class`, id, title key, start |
| Mark from before, with an id only | `id`, id |

- Id: half of an emoji or any other broken character is replaced by U+FFFD, then the text is trimmed. A blank id, or one
  of more than 512 bytes, has no key.
- Title key: made from the raw title of the school, after the same replacement. It may be empty.
- Start: `YYYY-MM-DDTHH:MM:SSZ`, without fractions of a second.
- To check another implementation: `class`, `1`, `math`, `2026-10-05T06:00:00Z` gives
  `5db5847cfc438396bca3e2818f90f9f4c7e049115c199ae87af24667bde08bed`, and `id`, `1` gives
  `605096a310e4908def91488e2d873d6bd9f4a9930bcb42eeac08d6f0ccf3ba0e`.

**A calendar is removed only when the student removed it.** One that is empty, hidden, loading or in error still counts,
so a mark never passes to a class of another calendar that has the same id.

**Ids are text**, trimmed, 1 to 512 bytes. Imported data already has ids that are not UUIDs.

Copies are written from the first version that has them, and filled in for existing edits before the
next refresh replaces the timetable. This needs no account and ships first.

**What our parsers produce is a contract.** Edits follow a class by the title, start, end, place and id
that our server reads from the school's file. A correction that changes one of them for classes that
already exist is a change to students' data. Real files kept as fixtures fail in CI when it happens.
Such a change then ships with a plan: accept both forms for a time, or convert the stored copies.

## Options considered

| Option | Why not |
| --- | --- |
| Follow the id only | Loses edits, or moves them to another class |
| Give each class a permanent id on the server | Changes the result for 0.2 to 0.5% of edits, needs a new table and matcher, and one bad match becomes permanent on every device ([X02](../research/X02-event-identity.md), section 5) |
| Follow the title only | Also hits 11 to 24 other classes |
| Rewrite the copy after each match | Creates sync traffic on every device and makes one bad match permanent |
| The id of the school as the key | Two calendars can hold two classes with the id "1". Hiding one would clear the exam mark of the other |
| Put the calendar in the key | Every calendar replacement would rename every mark |

## Tradeoffs and consequences

- Some moves cannot be followed: to another week in Hyperplanning or CELCAT, or any move in a file
  with random ids. Those tasks go to "Tâches sans cours".
- A class that differs from its copy by two of its id, title and start is not found, whether the school changed them at
  once or one after the other. The edit is kept, and returns if the class matches its copy again.
- Parallel groups with the same title, start and place can be confused with each other.
- Two classes of one course that swap their times keep their edits on the date, not on the class.
- The same class present in two calendars shares its marks. Two different classes with one id do not, although the
  phone can still show only one of them, as today.
- A class moved between the marks of two offline devices has two records. Both apply, and one gesture clears both.
- The server's own detection of changed classes has the opposite defect and can send false alerts. It
  is corrected in its own ticket and is independent of this decision.

## Approval

- D06: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D06-class-identity.md` body sha256 `96d4fd6b8653`
- Completed after the approval, 2026-12-23, without changing the rules: the exact text of both keys, and what counts as a
  removed calendar. Written with T08 (#732) and checked by its independent reviewer.
