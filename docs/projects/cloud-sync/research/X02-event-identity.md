# X02. How stable is the identity of a school event?

Checked 2026-12-23. Code read at `origin/main` `02f4ed27`. Paths are relative to the repo.
Labels: **OBSERVED** (I read it or measured it), **INFERRED** (follows from what I observed), **NOT CHECKED**.

## 1. Summary

1. ADE and Hyperplanning UIDs are **not** random. In real histories, an unchanged class kept its UID in over 99% of refresh-to-refresh comparisons.
2. But a UID names a **position**, not a class: activity + session position (ADE), course + week number (Hyperplanning, CELCAT web ids). It can disappear while the class is unchanged, or move to another class.
3. In real histories, a UID-only edit was lost although its class had not changed in 0.2% (ADE), 3.2% (Hyperplanning) and up to 15% (one CELCAT group) of cases.
4. It landed on the wrong class in about 0.4% of ADE cases and 5.8% in one CELCAT feed with many parallel groups.
5. Storing the title, start, end and location next to the UID, and checking **content first, UID second**, removes nearly all of both failures.
6. "UID first, then title and start" (the R03 rule) fixes the losses but keeps every wrong attachment.
7. A server-issued event id built on today's change matching is **no better than the UID**. With a new matcher it would change under 0.5% of outcomes on ADE and Hyperplanning. Do not build it now.
8. Two imports of the same link give the same UIDs, except on feeds with random UIDs. Two different Hyperplanning exports of one class never do.
9. Everything recommended here can ship before accounts, on the device alone.
10. Side finding: the server's random-UID check only works while more than half of the feed is still in the future. After that, it logs every future class as cancelled and new at each refresh.

## 2. Recommendations, ranked by confidence

### R1. Store a snapshot of the class with every edit (very high)

Applies to a hidden event, an exam mark on one session, and a checklist item's owner.

| Field | Why |
| --- | --- |
| `kind` | hidden, exam forced, exam dismissed, checklist owner |
| `calendarId` | A hint, not part of a strict key. If that calendar is gone, search the student's other calendars. |
| `uid` | Raw, trimmed, never rewritten |
| `title` | Raw API title, not truncated, not the student's own rename. Also used to show an orphan. |
| `titleKey` | Normalised title, using the existing rule in `mobile/src/features/subject-customization/data/normalize.ts:19-27` |
| `startsAt`, `endsAt` | UTC instants. `endsAt` is for display only. |
| `location` | Breaks ties between parallel groups |
| `hadTwin` | True if another class had the same title and start when the edit was made |
| `ownerType` | Checklists only: school event or personal event. Personal events skip all matching below. |

Record id: a UUID for checklist items (they already have one). For hidden events and exam marks, a fixed key from `kind + calendarId + uid` lets two offline devices that make the same edit converge. If two records resolve to the same class, treat them as one and let the latest edit win.

### R2. Resolve at read time, content first (high)

The function is pure: record + current calendar gives a class or nothing. It never rewrites the record. Two devices holding the same calendar get the same answer.

1. Same UID, same title, same start: take it.
2. Same title and start, and exactly one of them has the same location: take it.
3. Same title and start, and `hadTwin` is false: take it if there is exactly one (the room or UID changed). If there are several, orphan.
4. Same UID, **and** the title or the start still agrees, **and** the start moved by 120 days or less: take it (moved or retitled). Show "moved from ..." on exams and checklists.
5. Otherwise: orphan.

For Hyperplanning, compare UIDs without the exported resource, so `Cours-3651-1-<resource>-Index-Education` becomes `Cours-3651-1`. I did not simulate this part. Section 6 supports it.

Why each guard exists:

- **Content before UID**: stops an edit following a UID that now names another class.
- **`hadTwin`**: without it, 17% of synthetic edits (every class with a parallel group) jumped to the parallel group after a simple move.
- **One agreeing field in step 4**: rejects a reused UID. It costs little: both fields changed in 31 of 62,821 Hyperplanning cases and 10 of 7,718 ADE cases.
- **UID still needed in step 4**: on 2026-08-31 one Bordeaux tracker corrected its time zone, which shifted 121 of 162 classes at once. Only the UID could follow that.
- **120 days**: rejects reuse in the next school year. The longest real move with a kept UID was 36 days.

### R3. What an orphan does (high)

| Edit | When its class is not found | Why |
| --- | --- | --- |
| Hidden event | Nothing is hidden. Keep the record. | Showing a class too many is safe. Hiding the wrong one makes a student miss it. |
| Exam mark | Keep it, and list "exam mark without a class" with the old title and date until that date has passed | A lost exam mark matters |
| Checklist | Always show the items, under the old title and date, with "attach to another class" | Today they vanish from the hub without a word |

Do not delete orphans during a sync. A cancelled class can come back, and all three edits should return with it.

### R4. Do not issue server event ids for now (high)

See [section 5](#5-should-the-server-issue-a-stable-event-id).

### R5. Keep title rules, but only as rules (high)

"Hide all classes named X" and "this subject is an exam" should stay separate records keyed by `titleKey`. Never use a title to find one class: it also hits 11 to 24 other future classes on average. Hidden names should move from exact text to the shared normaliser.

### R6. Fix the server's change matching as its own ticket (medium high)

It does not block sync. See the side finding in [section 3.1](#31-server).

## 3. Evidence: the current code

### 3.1 Server

All OBSERVED unless marked. Paths below are under `server/src/modules/`.

**Fetch**

- The strategy is chosen by school code or URL (`fetch/services/fetch.service.ts:17-21`). Events are then transformed, and those marked `canceled` are dropped (`:57-81`). Only Le Havre sets that mark, from "Absence" lines (`fetch/pipes/hyperplanning-description-pipe.ts:4-15`).
- The parser does not read `STATUS`, so `STATUS:CANCELLED` is ignored. It also skips `LAST-MODIFIED` and `CREATED`.
- A UID repeated inside one feed is merged into one event (`fetch/parsers/parse-ical.ts:408-476`). `RRULE` is not expanded, so today one UID is one displayed event.
- ADE exports are requested for 12 months back and 12 months ahead (`fetch/renamers/ade-export-window.ts:1-2`), so older classes leave the feed.

**UID generation**

- Only when the feed gives none: first 10 letters of the title, then a UUID v5 of `title-start`, then `@timecalendar.app` (`fetch/pipes/generate-uid-pipe.ts:6-23`).
- It runs before the school's own title changes (`fetch/strategies/school-strategy.ts:31`, `fetch/pipes/pipes.ts:5-8`).
- ESIEE and Angers titles are rewritten by the server. A change to such a rule changes many titles at once, while the UIDs stay.
- So, on a feed without UIDs, a move or a title fix gives a new UID, and two parallel classes with the same title and start share one UID.

**Storage**

- All events of a calendar are one JSON column, overwritten whole (`calendar/models/calendar-content.entity.ts:61-79`, `calendar/repositories/calendar-content.repository.ts:36-107`). There is no row or id per event.
- An empty feed raises an error, so the old content is kept (`calendar-sync/services/calendar-sync.service.ts:366`).
- Every import creates a new calendar and token, with no lookup by link (`calendar-sync/services/calendar-sync.service.ts:66-92`).

**Change detection** (`calendar-log/models/change-detection/find-event-changes.ts:58-149`)

- Events are paired by UID. A pair with a different title, room, start or end is "changed".
- "Random UID" is not a property of a calendar. It is recomputed at each refresh and saved nowhere (`:119-146`). It applies when the number of future classes that have a new UID but identical content is **more than half of all events in the feed**, past ones included, and more than 5.
- In that mode it compares by exact content and always returns an empty "changed" list, so a real move appears as one removal and one addition.
- No old-to-new UID link is stored, and clients still receive the changing UIDs.
- The three older helper files beside it (`detect-bad-ical-implementation.ts`, `find-new-events.ts`, `find-removed-and-changed-events.ts`) are imported only by tests.

**Side finding: the random-UID check stops working mid-semester.** I ran the real function on a synthetic feed of 168 classes with random UIDs and no real change:

| Feed contents | Result |
| --- | --- |
| This semester only | Correct through week 6. From week 7, every future class is reported removed and added (84 + 84 in week 7, 12 + 12 in week 13). |
| This semester and the previous one | Never correct, even on day 1 (168 + 168) |

The merge step then turns these into one "cancel" and one "new" per class, because it groups by UID (`notification-pipeline/models/merge-calendar-changes.ts`). INFERRED: students on such feeds can receive false alerts. The same happens on a smaller scale on Hyperplanning, where 1,269 of 36,608 real refreshes with future classes contained at least one unchanged class under a new UID.

### 3.2 Clients when a UID disappears

| Edit | Today | Source |
| --- | --- | --- |
| Whole calendar | Each sync deletes and rewrites the event table. Nothing re-attaches edits. | `mobile/src/features/calendar/data/sync/repository.ts:50-118` |
| Hidden event | The class reappears. The UID stays in a list with no title or date. | `mobile/src/features/calendar/data/hidden-filter.ts:16-25`, `mobile/src/features/hidden-events/data/store.ts:35-68` |
| Hidden by name | Exact text match. One changed letter stops it. | same |
| Exam mark on one session | Silently inactive | `mobile/src/features/calendar/data/exam-overrides.ts:29-34` |
| Exam mark on a subject | Normalised title, so it survives case and spacing changes | same |
| Checklist | Items disappear from the tasks hub. The rows remain, unreachable. | `mobile/src/features/tasks-hub/data/selectors.ts:67-78` |
| Event page | "Not found" | `mobile/src/features/calendar/data/event-details.ts:196-240` |

If a UID **comes back on another class**, that class silently inherits the edit.

Web has none of these edits yet. Two differences matter for later:

- Web keys events by calendar + UID + start (`web/src/modules/calendar/business/workspaceEvents.ts:127-154`). Mobile uses the UID alone across all calendars.
- Web cuts titles and UIDs at 300 characters and adds "…" (`web/src/modules/calendar/data/mappers/calendars.ts:18-20,46-51`). The snapshot must be built from the uncut title. In one Hyperplanning school, 6 of 28,735 titles were longer, up to 1,258.

## 4. Evidence: real feeds

### 4.1 Sources

I used public GitHub repositories that save a school feed again and again, which gives a history of real refreshes. This is stronger than fetching twice.

| Source | System | Content |
| --- | --- | --- |
| [HEB-ESI/horaires-ics](https://github.com/HEB-ESI/horaires-ics) | Hyperplanning | 98,094 file versions, 2021 to 2026 |
| [medialab/metis-calendars](https://github.com/medialab/metis-calendars) | ADE, Paris | 418 versions, 2022 |
| [OscarIsorez/Timetable](https://github.com/OscarIsorez/Timetable) | ADE, Bordeaux | 630 versions, 2023-24 |
| Magloire07/ade, nezzeur/edt, llclarall/ENT | ADE, including Eiffel | about 25 versions |
| LianilVIII/celcat_calendar, Hizaak/celcat-ics-subscription | CELCAT web data, Bordeaux | 58 and 36 versions of the same group, autumn 2026 |
| R0R033/edt (timetable file only) | CELCAT web data, Bordeaux | 34 versions, autumn 2026 |

I found no vendor document that specifies UID behaviour for any of the three systems. The Index Education page on iCal export covers only subscription and week selection ([source](https://docs.index-education.com/docs_fr/fr-hyperplanning-support-fiche-537-2190-recuperer-son-emploi-du-temps-au-format-ical.php)).

### 4.2 What a UID means in each system

**ADE Campus (Adesoft).** `ADE` + hexadecimal of `project-activity-session-repetition`. The [ade2ics README](https://github.com/1mt4y/ade2ics) describes the same format, and I decoded samples such as `2025-2026-EIFFEL-11886-0-4`.

- The project name usually contains the year, so every UID changes each year. One school runs several project copies at once (KAE-Lab/UKit, `docs/sources-externes.md`). INFERRED: exporting from another copy changes every UID.
- Session and repetition are **positions and can be renumbered**. Of 222 activity edits, 10 renumbered other sessions. Clearest case, on 2022-01-28: the first session of an activity was removed and every later UID moved to the following week's class.
- The UID does not depend on which group is exported: 51 of 53 classes seen in several Eiffel files had one UID everywhere.

**Hyperplanning (Index Education).** `Cours-<course>-<week>-<exported resource>-Index-Education`.

- The second number is the week of the school's database year. The implied first Monday is constant within each year (for example 2025-09-15 for 6,309 events).
- So a move to another week changes the UID. I saw 532 moves within a week with the UID kept, and none to another week.
- The last part is the **exported resource**, not the teacher as R03 says. [ScoDoc's sample](https://scodoc.org/EmploisDuTemps/) has the same shape.
- Schools recreate or split courses: 6,622 comparisons had an unchanged class under a new UID, and 6,512 of those had a new course number.
- Course numbers restart with a new database. INFERRED: a UID can be reused in a later year. I found none inside one file.
- Titles contain the teacher and groups, and changed in place 31,817 times. In the sample I checked, the first part of the title survived 8,496 of 8,508 text changes.

**CELCAT.** Several formats exist.

- Web data ids end in `<event>:<week>`. The implied first Monday is the same for all 378 events of the sampled feed. An older native export (Nantes, 2012) follows the same event-and-week pattern on all 175 events.
- Courses are often recreated. In one Bordeaux group, batches of 2 to 34 classes got new event numbers **8 times between September and December 2026**, with the same title, time and week. Two independent trackers recorded the same batches, within about a day of each other. A tracker for Lodz reports the same behaviour (`ilhandemirel/celcat-timetable-tracker`, README).
- One native export sample had 310 events for only 290 UIDs. INFERRED: our parser would merge the repeats and lose sessions.
- CELCAT's own `CalendarFeed` product gives UIDs that look random (version 4 UUIDs). It is the main suspect for the random-UID case. **NOT CHECKED** across two fetches: every link I found is personal.

**Others.** Outlook 365 feeds were reported in 2017 to issue new UIDs per request (The Events Calendar support forum). NOT CHECKED since.

### 4.3 Replay on real histories

Method: place an edit on every future class at up to 8 dates per file. Look again at the last refresh before the day of the class. The server replay uses a Python port of `findEventChanges`, which matched the real TypeScript on all 3,000 random test pairs.

"Lost" means the edit found nothing although a class with the same title and start was still there. "Wrong" means it sat elsewhere although such a class was still there, or it followed a UID to a class that already existed when the edit was made. The second kind of "wrong" was checked for moves with the same title only.

| Source (edits) | Identity | Same title and start | Followed a move or retitle | **Lost** | **Wrong** | Title and start both changed | No such class any more |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **ADE**, 5 repos (7,718) | UID only | 6,638 | 131 | 15 | 30 | 10 | 894 |
| | UID, then title + start | 6,653 | 131 | 0 | 30 | 10 | 894 |
| | **Content first (R2)** | 6,677 | 131 | 0 | 6 | 0 | 904 |
| | Server id, today's matching | 6,629 | 130 | 24 | 30 | 10 | 895 |
| | Server id, new matching | 6,677 | 138 | 0 | 0 | 2 | 901 |
| **Hyperplanning**, 1 in 3 files (62,821) | UID only | 55,650 | 2,783 | **2,026** | 3 | 31 | 2,328 |
| | UID, then title + start | 57,618 | 2,783 | 58 | 3 | 31 | 2,328 |
| | **Content first (R2)** | 57,621 | 2,783 | 58 | 0 | 0 | 2,359 |
| | Server id, today's matching | 55,296 | 2,777 | **2,379** | 4 | 39 | 2,326 |
| | Server id, new matching | 57,641 | 2,955 | 35 | 3 | 8 | 2,179 |
| **CELCAT**, one group (1,024) | UID only | 759 | 8 | **155** | 0 | 0 | 102 |
| | **Content first (R2)** | 914 | 8 | 0 | 0 | 0 | 102 |
| | Server id, today's matching | 759 | 8 | **155** | 0 | 0 | 102 |
| | Server id, new matching | 914 | 15 | 0 | 0 | 0 | 95 |
| **CELCAT**, many parallel groups (1,901) | UID only | 1,658 | 17 | 8 | **110** | 0 | 108 |
| | **Content first (R2)** | 1,666 | 17 | 50 | 60 | 0 | 108 |
| | Server id, today's matching | 1,658 | 17 | 8 | **110** | 0 | 108 |
| | Server id, new matching | 1,658 | 17 | 8 | 110 | 0 | 108 |

How to read it:

- Nobody recorded which class is truly which. "Same title and start" is a good sign, not proof. **Content first wins part of these columns by construction**, because the columns are defined by title and start. The synthetic test below has a known truth and covers that gap.
- One class can appear in several export files, so the counts are not independent.
- Classes sharing title and start with another class: 0.6% (Hyperplanning), 0 to 3% (ADE), 28% of edits in the last CELCAT feed. That last case is the weak spot of any content rule.
- A title rule still matched something at the end in 89% (ADE), 95% (Hyperplanning) and 96 to 100% (CELCAT) of cases.

### 4.4 Synthetic simulation

12 activities over 14 weeks. One runs twice a week, and two are parallel groups with the same title and start. Edits are made at the end of week 2 on each of the 144 future classes in turn.

Cells are **stay / lost / wrong** in percent for the edited class. "Stay" also counts the right answer "no class" when it was cancelled for good or the year changed. The 17% steps are exactly the parallel groups.

**Feeds that identify a class by course + week (Hyperplanning, CELCAT)**

| Scenario | UID only | UID, then title + start | **Content first (R2)** | Server id, today's matching | Server id, new matching | Title only |
| --- | --- | --- | --- | --- | --- | --- |
| Moved by one hour | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 |
| Moved to another day, same week | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 |
| Moved to another week | 0/100/0 | 0/83/17 | 0/100/0 | 0/100/0 | 0/100/0 | 100/0/0 |
| Room changed | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 |
| Title corrected, one class | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 0/0/100 |
| Title corrected, whole course | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 0/67/33 |
| Duplicated (other slot, or same slot) | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 | 100/0/0 |
| Cancelled then restored, same id | 100/0/0 | 100/0/0 | 100/0/0 | **0/100/0** | 100/0/0 | 100/0/0 |
| Cancelled then recreated, new id | 0/100/0 | 83/17/0 | 100/0/0 | 0/100/0 | 100/0/0 | 100/0/0 |
| Cancelled for good | 100/0/0 | 83/0/17 | 100/0/0 | 100/0/0 | 100/0/0 | 0/0/100 |
| New year, course numbers reused (worst case) | 0/0/100 | 0/0/100 | 100/0/0 | 0/0/100 | 100/0/0 | 67/0/33 |
| Every UID changes at once | 0/100/0 | 83/17/0 | 100/0/0 | 100/0/0 (until mid-semester, see 3.1) | 100/0/0 | 100/0/0 |
| Imported again as a second calendar | 100/0/0 | 100/0/0 | 100/0/0 | **0/100/0** | **0/100/0** | 100/0/0 |
| Two classes of one course swap slots | 0/0/100 | 0/0/100 | 0/0/100 | 0/0/100 | 0/0/100 | 100/0/0 |

"Title only" keeps the right class in many rows, but it also hits about 18 other classes each time.

**ADE when positions are kept**: the same, except that a move to another week is 100/0/0 for all, and the new-year row is 100/0/0 for all but title only. For the swap, UID only, UID then title + start, and today's server matching stay at 100, while content first and the new server matching are 100% wrong.

**ADE when positions are renumbered** (worst case, seen in 10 of 222 real activity edits). The main rows that differ:

| Scenario | UID only | UID, then title + start | **Content first (R2)** | Server id, today's matching | Server id, new matching |
| --- | --- | --- | --- | --- | --- |
| Moved past the next session | 8/0/92 | 8/0/92 | 8/0/92 | 8/0/92 | 8/92/0 |
| Cancelled then recreated, new id | 0/8/92 | 7/1/92 | 100/0/0 | 0/8/92 | 100/0/0 |
| Cancelled for good | 8/0/92 | 7/0/93 | **8/0/92** | 8/0/92 | 100/0/0 |
| ... edits on other classes of that course | 50/46/4 | 88/8/4 | **100/0/0** | 50/46/4 | 100/0/0 |
| Moved, then an earlier session removed | 0/8/92 | 0/7/93 | **0/8/92** | 0/8/92 | 100/0/0 |

This is the one place where a server with a new matcher clearly wins: it knows the target class already existed. A device that sees only the edit and today's calendar cannot know that. In the real ADE data it happened 6 times in 7,718.

**Random UID at each fetch**

| Scenario | UID only | UID, then title + start | **Content first (R2)** | Server id, today's matching | Server id, new matching |
| --- | --- | --- | --- | --- | --- |
| Nothing changes | 0/100/0 | 83/17/0 | 100/0/0 | 100/0/0 (until mid-semester, see 3.1) | 100/0/0 |
| Moved (hour, day or week) | 0/100/0 | 0/83/17 | 0/100/0 | 0/100/0 | 0/100/0 |
| Room changed | 0/100/0 | 83/17/0 | 83/17/0 | 0/100/0 | 100/0/0 |
| Title corrected | 0/100/0 | 0/83/17 | 0/100/0 | 0/100/0 | 0/100/0 |
| Cancelled then restored | 0/100/0 | 83/17/0 | 100/0/0 | 0/100/0 | 100/0/0 |

**No UID in the feed** (server hash of title + start): every identity except title only loses 91% and misplaces 9% after a move or a title fix. The 9% are parallel groups, already collapsed into one UID before the edit.

**Should the snapshot be refreshed after each match?** No. It helps in one chain (moved, then renumbered: 100/0/0 against 0/8/92) but hurts when a class is cancelled and restored on a renumbered feed (8/0/92 against 100/0/0). It would also create sync writes on every device.

One limit: the "every UID changes at once" row assumes titles stay the same. For Hyperplanning that is false between export types, see section 6.

## 5. Should the server issue a stable event id?

**Not now.** What it would take:

- A table with one row per event per calendar, including classes that are gone. Without that memory, a cancelled then restored class loses its edit. Today's storage has no per-event row at all.
- A new matcher. Today's matching gives the same or worse results than the plain UID.
- Writing those rows in the same transaction as the content, plus an API field and client changes.
- A shared calendar per school link, if ids should survive a second import. Many links are personal, so few would be shared.

What it would buy, compared with R2: a different outcome in 298 of 62,821 Hyperplanning edits (0.47%), 17 of 7,718 ADE edits (0.22%), and 7 of 1,024 in one CELCAT group. In the CELCAT feed with parallel groups it was not better.

It also adds a new kind of failure: one bad match on the server is permanent and hits all devices. A read-time rule can be corrected in the next release, because the original facts are still in the record.

If it is built later, the R1 record still works: add the server id as one more field and keep the snapshot as fallback.

## 6. Do two imports of the same feed give the same ids?

| Case | Same UID? | Does R2 still match? |
| --- | --- | --- |
| Same link, ADE, Hyperplanning, or CELCAT event + week ids | Yes | Yes |
| Same link, feed without UIDs | Yes. The hash uses only title and start. | Yes |
| Same link, random UIDs | No. Two devices on the **same** server calendar do agree, because they read the same stored copy. | Yes, unless the class moved or was retitled in between |
| ADE, another group, same project | Yes (51 of 53) | Yes |
| ADE, another project copy | No (INFERRED) | Yes, by title and start |
| Hyperplanning, another export type (course, group, room or teacher) | **Never** (0 of 3,223) | Only with the shortened UID. The full title also differs (equal in 2 of 3,223). Grouped by course number and week, the start agreed in all 3,223 and the first part of the title in 3,212. |

So when two devices sign in to one account with the same school feed, merging edits is safe if the edits resolve by R2 and `calendarId` is only a hint.

## 7. What can ship before accounts

In this order:

1. **Save the snapshot with each new edit** on mobile, and fill it in for existing edits from the local event table **before the next sync replaces that table**. Old edits whose class is already gone stay UID-only.
2. **One shared resolver** (R2) for hidden events, exam marks, checklists and the event page. Give it a table of test cases that web can reuse, so both platforms agree.
3. **Orphan display** for checklists and forced exam marks (R3).
4. **One title normaliser** for hidden names and exam subjects.
5. Separately, on the server: match unchanged content before UIDs in `findEventChanges`, and compare against future classes only. No schema change.

Steps 1 to 4 need no server work and are useful even if accounts never ship. Step 1 is the urgent one: each week without it adds edits that may never be repairable.

## 8. Failures to accept

| Failure | How often | What the student sees |
| --- | --- | --- |
| Class moved to another week on Hyperplanning or CELCAT | Rare: at most 886 of 818,433 Hyperplanning refresh comparisons | Orphan, can be re-attached |
| Class moved or retitled on a feed with random or no UIDs | Every time | Orphan |
| Two classes of one course swap slots | Cannot be told apart from renumbering | The edit stays on the date and time |
| ADE class cancelled and the rest renumbered | 6 in 7,718 | The edit moves to a later class of the same course. The "moved from" label reveals it. |
| Parallel groups with the same title, start and room | Mostly in feeds covering a whole year group | Possible wrong group, or orphan |
| Title and start changed together | 0.05 to 0.13% | Orphan |

## 9. What I could not check

- **No live double fetch succeeded.** Two public Paris feeds returned 404. Caen (two attempts) and Pau (one attempt) did not answer. The repository histories replace this for ADE and Hyperplanning, but not for CELCAT `CalendarFeed`.
- Which production calendars have random or missing UIDs. That needs a production query, which was out of bounds.
- CELCAT histories come from its web data, converted by hobby scripts, not from native `.ics` exports.
- Hyperplanning evidence comes from one school (HE2B ESI, Brussels). French schools may name things differently.
- The exact share of ADE schools that renumber. The 222 edits come from five small sources.
- The false alerts in 3.1 are read from code and from a function run, not seen on a device.

## 10. What would change my mind

- A count of production calendars showing random or missing UIDs on more than about 5% of active calendars. Then the server matcher becomes worth building, first to stop false alerts.
- Many orphans in real use, for example over 2% of active checklist owners per month.
- A product need for ids across students, such as shared notes on a class. Sharing is out of scope today.
- A vendor document promising a stable id in another field.

## 11. Open questions

| Question | My default |
| --- | --- |
| Is a moved class still hidden? | Yes, if the UID and title agree |
| Should an exam mark follow a moved class silently? | It follows, with a "moved from" label |
| How long are orphans kept? | Hidden and exam marks: to the end of the school year. Checklists: until the student deletes them. |
| Should the app suggest a new class for an orphan? | Yes, if there is exactly one new class with the same title. Never attach it automatically. |
| Should title rules on Hyperplanning use only the first part of the title? | Not yet. It looks promising, but the evidence is one school. |
| Should title rules carry over to a new school year? | Yes, as today |
| If `RRULE` is expanded one day? | The UID alone stops being enough. The start is already in the record. |

## 12. Reproduce

Throwaway code is in [`X02-event-identity/`](X02-event-identity/README.md), with the address and commit of each public history: `sim/sim.ts` (synthetic test, using a copy of the real `findEventChanges` with only its import lines changed), `scripts/replay.py`, `scripts/transitions.py`, `scripts/ade_index.py`, `scripts/hp_week.py`, `scripts/crosshp2.py` and `scripts/check_port.py`. The cloned feeds contain teacher names, so do not copy them into the repo.
