---
kind: project
id: repeating-events
profile: full
status: shipped
decision: go
autonomy: off
---

# Repeating personal events

## Intent

A student adds their sport session, the course missing from the timetable or their internship once, and it shows on
every date, on the phone and on the website. Today they type it again every week.

## State

- Product: `approved`, decision `go`
- Technical design: `approved`, with D01 to D05
- Roadmap: `approved`
- Readiness: `shipped`. The twelve tickets are on `main` and checked. Three screens of the phones stay behind their reference: [P03](product.md#p03-it-feels-like-the-phone-it-runs-on)

## Delivery

- Run: `repeat-e01`, on T3 Code, mandate `end` of 2026-12-25
- Phase: finished on 2026-12-27. The plan is on `main` since #886. The checks and the comparison are in the [result of the QA](epics/E01-repeating-events/README.md#result-of-the-qa)
- On `main`: T01 (#906, #951, #964), T02 (#888), T03 (#947, #1007, #1021, #1037, #1045, #1046, #1050), T04 (#945, #977, #1013, #1065), T05 (#990), T06 (#995, #1004, #1041, #1056), T07 (#963, #969),
  T08 (#974), T09 (#982, #985, #992, #1035), the forms of both apps (#1047, #1055), small repairs of the website (#1057) and of the phone (#1061), T10 (#970, #1018, #1027), T11 (#900, #928), T12 (#903, #935, #936, #949, #966), the long lists of the phone (#958, #959),
  its date dialog on Android (#1038), what the server and the sync engine do with a task moved to a deleted event (#979, #980), and the questions about a date, shared by both apps (#987)
- Last checked commit of `main`: `e04fd95f4`. Commits after it (#1054, #1063) touch the phone and were not played with a series
- "Répéter" is open on the website in production since 2026-12-28. On the phones it stays hidden until version 4 is in the stores.
- Next: the owner's list under [After delivery](roadmap.md#after-delivery)

## Approval log

- Autonomy mandate: given by human (owner), 2026-12-24, stage `roadmap`, no delivery backend, relayed by the agent of
  another T3 Code thread: "new thread to project planning the repeating personal events feature auto until (in parallel:
  roadmap is approved and done, and mockups are done both on web and on mobile via UI hill climb + comparison with google
  calendar apple and all the other calendars) so we end up with a ready roadmap AND real screenshots of mobile and web
  (remember for native it needs to feel NATIVE)"
- Autonomy mandate: given by human (owner), 2026-12-25, stage `end`, delivery on T3 Code, chosen by the agent because no
  backend was named: "hey can we go further and auto until the end this project"
- Guidance by human (owner), 2026-12-24, about the mockups: Google Calendar and Apple Calendar are the minimum, and doing better than them is wanted.
  The repeat symbol on the tiles is accepted.
- Product: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-product-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; the text is the one of the amendment
- Product, amendment (numbers of people, check after the release, P02 and P04): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence `product.md` body sha256 `423a0f512b8c`
- D01: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence `decisions/D01-one-event-with-a-rule.md` body sha256 `41eeca637320`
- D02: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence `decisions/D02-a-changed-date-is-an-event.md` body sha256 `bded77d5bd5d`
- D03: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence `decisions/D03-this-following-all.md` body sha256 `ef188242616b`
- Design: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence `design.md` body sha256 `5e56b96e8cc6`
- Product, amendment (merged as it is built, before 4.0.0): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `1d94f140d78d`
- D02, amendment (a consequence): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D02-a-changed-date-is-an-event.md` body sha256 `ec7601d0eb32`
- D04: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D04-merged-hidden.md` body sha256 `a015dc845914`
- Design, amendment (the switch, the order of the merges, what is needed only for an old app): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `2418999c2a6f`
- D05: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D05-native-controls.md` body sha256 `db1be3777c94`
- D03, amendment (the only date that shows): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `c02a381a167c`
- D04, amendment (format 2 with the migration, store versions): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D04-merged-hidden.md` body sha256 `3efe43abee4f`
- Design, amendment (format 2 with the migration, the website database, the signature of `datesBetween`): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `2182f591b5b7`
- Product, amendment (two choices named, the order of the cuts): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `d3cd0ac476e9`
- `screens.md`, `design-system.md`, the roadmap, the epic and the tickets: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; condition: the details page of Android and its recording
- Design, amendment (a field never changes, what an undo on 4.0.0 gives back): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `9ec9161d588a`
- Product, amendment (what the Android references are, the last round on the details): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-details-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `186bce083f2c`
- Product, amendment (the details on Android after the fourth round): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-details-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `57cd58b77617`
- Ready: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-details-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; the plan is ready once the fourth round is judged, whatever its result, and the recording exists. Both are done
- `design-system.md`, `screens.md`, T06 and T12, amendment (the red of what deletes on iPhone): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-red-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"
- Roadmap, amendment (what T04 waits for, and when the first part of T01 is ready to merge): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-judge-906, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"
- D02, amendment (`partOf` and `repeat` are always written together): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D02-a-changed-date-is-an-event.md` body sha256 `5632b93a9e06`
- D03, amendment (a changed date that starts to repeat): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `7ff2a1c856b5`
- Design, amendment (who meets whom at a joining, one open risk): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `2c7fef1c114d`
- D01, amendment (a day that is not picked, once it repeats): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D01-one-event-with-a-rule.md` body sha256 `1f0ff30a1880`
- D03, amendment (the day on the form always shows): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `af83b9d77569`
- Design, amendment (a cut can be two records): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `20ee4fb74f68`
- `screens.md`, amendment (months without a day, a repetition without a date, one more title): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `f97719aabff0`
- Design, amendment (what two devices can leave twice, what a deletion takes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-two-devices, round 2), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `6fc4fcfdf890`
- D02, amendment (when a name changes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D02-a-changed-date-is-an-event.md` body sha256 `67c79c48139f`
- D03, amendment (a changed date moved onto a date of the new repetition): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `e89da1e33ea2`
- Design, amendment (when a name changes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `90c06b1fab34`
- `screens.md` (the end counts from the day on the form) and `design-system.md` (the height of a sheet on a phone), amendments: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `b5fb8ffe27e4` and `a0e6bc4e4e75`
- D03, amendment (two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, tasks repeat-gate-t03-twins and repeat-gate-t03-first-leaves, round 4), 2026-12-25, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `68b462f51f40`
- Design, amendment (two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-twins, round 4), 2026-12-25, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `6bd2a551dae0`
- Design, amendment (the same date changed in two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-same-name-note, round 5), 2026-12-25, verdict
  option A, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `df7f70cbbffc`
- D02, amendment (which date holds the tasks of a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-same-name-note, round 5), 2026-12-25, verdict
  confirmed, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D02-a-changed-date-is-an-event.md` body sha256 `81b8ab5279d0`
- Design, amendment (a part that shows no date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-empty-part, round 6), 2026-12-25, verdict
  another option than those asked, the texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `0252852c801b`
- D03, amendment (a part that shows no date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-empty-part, round 6), 2026-12-25, verdict
  another option than those asked, the texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `e03ffd72a8b5`
- Roadmap, amendment (a condition before the switch opens, tasks moved to a deleted event): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-queue-order, round 2), 2026-12-25, verdict
  merge #964, repair the rule of the server apart; mandate: "hey can we go further and auto until the end this project"
- Design, amendment (who meets whom at a joining, seven cases): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-joining-cases, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `cc2294da85d7`
- Roadmap, amendment (a second condition before the switch opens, a task moved to an event already deleted): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-move-to-deleted, round 1), 2026-12-25, verdict
  the server deletes such a task and offers it back; mandate: "hey can we go further and auto until the end this project"
- T08, amendment (a text typed in a task while the event changes elsewhere): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-typed-texts, round 1), 2026-12-26, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"
- T09, amendment (how the end follows the start): approved by advisor (Claude Opus 5.6 xhigh, task repeat-e01-T09-1-advice-end, round 1), 2026-12-26, verdict
  option A, the rule applied; mandate: "hey can we go further and auto until the end this project"
- D03, amendment (an earlier day with a new repetition): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-earlier-day, round 1), 2026-12-26, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `54933076cf73`
- `screens.md`, amendment (what "Jamais" deletes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-earlier-day, round 1), 2026-12-26, verdict
  yes for that title only, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `b16acdd661c0`
- D03, amendment (the last date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  option A, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `607339e17e5d`
- Design, amendment (what is typed on dates that another device takes away): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  both limits accepted, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `560b38632d8c`
- `screens.md`, amendment (the last date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  option A, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `04169a4b120d`
- Product, amendment (the last date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  option A, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `f29f3ccf16bb`
- Design, amendment (what two or three devices can lose on the dates of a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-families, round 2), 2026-12-26, verdict
  the eight cases accepted without a repair, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `39927ce40a96`
- D03, amendment (another part between the two days): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-part-between, round 3), 2026-12-26, verdict
  approved with the text of the advisor, applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `728ade462bf6`
- `screens.md`, amendment (the open date goes away while its form is open): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-families-ab, round 4), 2026-12-26, verdict
  the repetition is picked again, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `696e7b03e1d2`
- Design, amendment (two more ways to lose a text already hidden): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-families-ab, round 4), 2026-12-26, verdict
  both accepted, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `bd633e22ee61`
- Design, amendment (which event an open screen acts on): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-open-date, round 5), 2026-12-26, verdict
  accepted with changes, all applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `309c73774250`
- `screens.md`, amendment (the words when the open event changed): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-open-date, round 5), 2026-12-26, verdict
  accepted with changes, all applied; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `81fbfe71382c`
- Design, amendment (ten cases of two devices accepted without a repair, news asked when an event is opened; the exact copy leaves the search of an open screen, as the verdict of round 5 asks
  when a review finds a hole in it): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-ten-risks, round 6), 2026-12-26, verdict
  `approve_with_edits`, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `1aa7044fd158`
- D03, amendment (a changed date that two parts give): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-two-owners, round 1), 2026-12-26, verdict
  `approve_with_edits`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `9af55db99b36`
- Design, amendment (a changed date that two parts give, a note typed on an event that shows once): approved by advisor (Claude Opus 5.6 xhigh, tasks repeat-gate-two-owners and
  repeat-gate-note-once, round 7), 2026-12-26, verdict `approve_with_edits`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `5d5a3241acd8`
- D03, amendment (what the student did not touch): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-untouched-hour, round 1), 2026-12-26, verdict
  `approve_with_edits`, text of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `dd63aa770855`
- D03, amendment (every part of the same day leaves): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-late-date, round 1), 2026-12-26, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `6c29b067eae0`
- Design, amendment (what arrives late after two parts of the same day separated; hidden dates that join an account): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-late-date, round 8),
  2026-12-26, verdict `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `52b7ebbb9ddc`
- Design, amendment (the day of a changed date that is deleted beside the one kept by "Jamais"; a deleted date that shows again after a deletion taken back): approved by advisor (Claude Opus 5.6 xhigh,
  task repeat-gate-freed-day, round 9), 2026-12-26, verdict `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `bdff1b29208c`
- Design, amendment (more cases of two devices that change one series, the words of the account screens for a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 10),
  2026-12-26, verdict `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `3f5d9b1fdf12`
- Design, amendment (what an open form follows, what two devices can still leave): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `design.md` body sha256 `809133b28535`
- D03, amendment (an open form follows its event): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D03-this-following-all.md` body sha256 `8607bf68f510`
- Product, amendment (what the built apps score, three screens behind their reference): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `approve` for the comparison, `revise` for what is left before the end, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `product.md` body sha256 `c69ca3cacfa4`
- `screens.md`, amendment (the row of the last class looks pressable, a tile too small shows no symbol, no mid dot): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `revise`, texts of the advisor applied; the words without a mid dot come from #1064; mandate: "hey can we go further and auto until the end this project"; evidence `screens.md` body sha256 `7eb0b65d1354`
- D05, amendment (what replaces the `Stepper` if it leaves its row): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 12), 2026-12-27, verdict
  `revise`, text of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence `decisions/D05-native-controls.md` body sha256 `ed86732e0ed8`
- Roadmap, epic and the end of the project (one display fault on iPhone left to #1073, what "done" asks of the journeys): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 12), 2026-12-27, verdict
  `approve` for the end, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"
- D05, amendment (the two buttons of a number are drawn by the app on iPhone): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-adv-d05-r1, round 1), 2026-12-28, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence e2b4d127b
- Autonomy mandate `end`: finished on 2026-12-27. Opening "Répéter" in production stays with the owner
- Opening on the website, with the amendments of the product and of D04: approved by human (owner), 2026-12-28; T3 Code thread of the project: "go ahead if you want to add repeating events to everyone
  just know we'll launch v4 rollout in the stores in a few weeks so it will be only available on web"
- Roadmap and D04, amendment (one release run of the simulator in the place of 14 nights in a row): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-stop-sorting-r1, round 1), 2026-12-29, verdict
  `approve_with_edits`, all edits applied; the approval of Cloud sync that these two lines follow ([its roadmap](../cloud-sync/roadmap.md#after-delivery))
