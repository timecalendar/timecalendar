---
kind: ticket
id: T11
epic: E01
status: planned
traces-to: [P03, D05]
depends-on: []
size: L
confidence: medium
---

# T11: Buttons, menus and panels of the website read better

## Outcome

On the whole website, a button that deletes looks like one, a main button is easy to read in the dark theme, and a menu shows what is picked. The screens of the series are built on these parts.

## Scope

- Every line of [the first table](../../design-system.md#website-what-the-whole-site-gets-t11): theme, tokens, `ColorSwatch`, `SegmentedControl`, `ChoiceRows`, `DetailRow`, `ResponsiveSheet`, the line of the current time, the empty state of the tasks.
- The part that each one replaces is deleted, and its uses move to the new one.
- A story for each state in both themes, and the contrast of each new pair of colors in the contrast test.
- A pull request that changes a token has the pictures of the sign-in pages, and is announced to the thread that deploys them before its merge.
- The rule of each part in the documentation of the design system: when to use it, and what replaces it elsewhere.

**Two pull requests:** the tokens, the buttons and the fields. Then the new parts and what they replace.

## Definition of done

- No screen keeps its own copy of a part of the table.
- No button, sheet or field changes its visible name or its role: the browser tests of Cloud sync find them by these. One exception: in "this class or all of them", "OK" becomes "Marquer" / "Mark", "Retirer" / "Remove" or "Masquer" / "Hide". The tests that press "OK" change in the same pull request.
- Each pair of text and ground has a contrast of at least 4.5 to 1.

## Acceptance and verification

- The stories of the design system and of the website, and their keyboard tests.
- Pictures before and after of each screen of the last column of the table, at 390 and 1440 pixels, in both themes, in the pull request.
- The sign-in pages, in an error too, and the public page that deletes an account, in both themes.
- The colors read the same way everywhere for a screen reader: one choice among several, moved with the arrows.
- The images of the dark sign-in pages in the documents of Cloud sync are taken again.

## Product QA

QA: required, before the merge, because the website goes to production with any deploy of the server. The whole website, sign-in pages included, in the dark theme. No sentence, button or field is harder to read than before.

## Likely work sites and reading

- `design/src/theme/`, `design/src/tokens/colors.ts`, `design/src/components/`, `keycloak-theme/`
- `web/src/modules/calendar/components/{EventDetailSheet,TimedCalendarGrid}/`, `components/SessionScopeDialogUI.tsx`, `ViewSwitcherUI`
- `web/node_modules/@lyrolab/frontend-shared/GUIDELINES.md`

## Size and confidence drivers

Small changes, but they move every page, the sign-in pages included.
