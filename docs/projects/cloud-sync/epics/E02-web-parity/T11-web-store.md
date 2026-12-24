---
kind: ticket
id: T11
epic: E02
status: in-progress
traces-to: [P07, D08, D09]
depends-on: [T04]
size: L
confidence: medium
---

# T11: [timecalendar] Two tabs stop erasing each other

## Outcome

Edits made in two tabs are both kept, a full storage is announced, and a student who already used the website finds everything after the update.

## Scope

- IndexedDB through Dexie, one row per item, one function for every write.
- Today's block is read at each start and compared with the last import. It is never written, so an old tab loses nothing.
- A guard refuses writes from a tab whose code is older than the database, and that tab offers to reload.
- Messages for full storage and for a private window, and one line: "Enregistré uniquement dans ce navigateur. Vider les données du site efface vos modifications." Texts from [screens.md](../../screens.md).
- Each calendar receives a random `subscription_id`. Its token stays what the server knows.
- The colour of a calendar can be changed. The limit of calendars goes from 12 to 30.
- Errors of the store are reported without content.

**Depends on:** limits and text cleaning come from the package of T04.

**Known limit:** the website cuts titles and class ids at 300 characters, and an edit keeps the key made from the cut
text, as today. Two long titles that start the same share their edits. The timetable keeps the whole texts. T45 converts
the subjects before anything is sent.

## Definition of done

- Nothing writes `tc_web_workspace_v1` any more.
- The first paint from local data is not slower than today, measured with 5 calendars.

## Acceptance and verification

- In Chromium, Firefox and WebKit: 80 edits at the same time in two tabs, an old tab after the update, storage full, private window, damaged block, a tab closed in the middle of a write.
- Import of ten recorded workspaces of today's version.
- Size of the page before and after, in the pull request.

## Product QA

QA: required, because it moves data students already have. On one local environment: start `main`, fill it, switch to the branch, reopen, and use an old tab at the same time.

## Likely work sites and reading

- `web/src/modules/calendar/store/calendarStore.ts`, `workspaceReducers.ts`, `workspacePersistence.ts`
- [X03](../../research/X03-web-store-and-parity.md) parts 1 and 5, with a prototype for the guard and the import in `research/X03-web-store-and-parity/`

## Size and confidence drivers

The prototype covers the difficult cases in three browsers. All screens read the store, so the change touches many files.
